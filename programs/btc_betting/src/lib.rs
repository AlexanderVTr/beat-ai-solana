use anchor_lang::prelude::*;
use anchor_lang::system_program;
use anchor_lang::Discriminator;

declare_id!("A2qZcwA27WLJNGBHPtq1XM2dNy8TvSV3PK7oLjcxoDV8");

pub const MIN_BETTING_PERIOD: i64 = 60;
pub const MIN_RESULT_DELAY: i64 = 60;
pub const MIN_BET_LAMPORTS: u64 = 100_000_000; // 0.1 SOL
pub const FEE_BPS: u64 = 200; // 2%
pub const MAX_BETS_PER_ROUND: u8 = 64;

/// Outcome of a round: who gets paid from the distributable (98%) pot.
#[derive(Debug, PartialEq)]
pub struct RoundOutcome {
    /// AI prediction was strictly closer than every player: nobody wins.
    pub ai_won: bool,
    /// (index into `bets`, lamports) for each winning bet.
    pub payouts: Vec<(usize, u64)>,
}

/// Picks winners among player bets `(amount, predicted_price)`.
/// The AI prediction (if set) competes as an entry: if it is strictly closer
/// to `actual` than every player, nobody wins and the pot is not paid out.
/// A tie between the AI and the best player goes to the player(s).
/// Otherwise the closest player(s) split `distributable` pro rata to stake.
pub fn resolve_round(
    bets: &[(u64, u64)],
    actual: u64,
    ai_prediction: Option<u64>,
    distributable: u64,
) -> RoundOutcome {
    let best = match bets.iter().map(|b| b.1.abs_diff(actual)).min() {
        Some(d) => d,
        None => return RoundOutcome { ai_won: false, payouts: vec![] },
    };
    if let Some(ai) = ai_prediction {
        if ai.abs_diff(actual) < best {
            return RoundOutcome { ai_won: true, payouts: vec![] };
        }
    }
    let winners: Vec<usize> = (0..bets.len())
        .filter(|&i| bets[i].1.abs_diff(actual) == best)
        .collect();
    let total: u128 = winners.iter().map(|&i| bets[i].0 as u128).sum();
    if total == 0 {
        return RoundOutcome { ai_won: false, payouts: vec![] };
    }
    let payouts = winners
        .into_iter()
        .map(|i| (i, (distributable as u128 * bets[i].0 as u128 / total) as u64))
        .filter(|&(_, share)| share > 0)
        .collect();
    RoundOutcome { ai_won: false, payouts }
}

#[program]
pub mod btc_betting {
    use super::*;

    pub fn initialize(
        ctx: Context<Initialize>,
        betting_period: i64,
        result_delay: i64,
    ) -> Result<()> {
        require!(
            betting_period >= MIN_BETTING_PERIOD,
            BettingError::BettingPeriodTooShort
        );
        require!(
            result_delay >= MIN_RESULT_DELAY,
            BettingError::ResultDelayTooShort
        );

        let clock = Clock::get()?;
        let state = &mut ctx.accounts.game_state;
        state.authority = ctx.accounts.authority.key();
        state.betting_period = betting_period;
        state.result_delay = result_delay;
        state.round_number = 1;
        state.current_round_start = clock.unix_timestamp;
        state.total_bets = 0;
        state.prize_pool = 0;
        state.ai_prediction = 0;
        state.ai_prediction_set = false;
        state.bump = ctx.bumps.game_state;

        emit!(NewRoundStarted {
            round_number: state.round_number,
            start_time: state.current_round_start,
            end_time: state.current_round_start + state.betting_period,
        });

        Ok(())
    }

    pub fn place_bet(
        ctx: Context<PlaceBet>,
        predicted_price: u64,
        bet_index: u8,
        amount: u64,
    ) -> Result<()> {
        require!(predicted_price > 0, BettingError::InvalidPrediction);
        require!(amount >= MIN_BET_LAMPORTS, BettingError::BetTooSmall);
        require!(
            bet_index < MAX_BETS_PER_ROUND,
            BettingError::TooManyBets
        );

        let clock = Clock::get()?;
        {
            let state = &ctx.accounts.game_state;
            let betting_end = state.current_round_start + state.betting_period;
            require!(
                clock.unix_timestamp < betting_end,
                BettingError::BettingClosed
            );
        }

        let round_number = ctx.accounts.game_state.round_number;

        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer {
                    from: ctx.accounts.player.to_account_info(),
                    to: ctx.accounts.game_state.to_account_info(),
                },
            ),
            amount,
        )?;

        let bet = &mut ctx.accounts.bet;
        bet.player = ctx.accounts.player.key();
        bet.amount = amount;
        bet.predicted_price = predicted_price;
        bet.round = round_number;
        bet.bump = ctx.bumps.bet;

        let state = &mut ctx.accounts.game_state;
        state.total_bets = state.total_bets.checked_add(1).unwrap();
        state.prize_pool = state.prize_pool.checked_add(amount).unwrap();

        emit!(BetPlaced {
            round_number,
            player: bet.player,
            amount,
            predicted_price,
        });

        Ok(())
    }

    pub fn set_ai_prediction(ctx: Context<AdminOnly>, ai_prediction: u64) -> Result<()> {
        require!(ai_prediction > 0, BettingError::InvalidPrediction);

        let clock = Clock::get()?;
        let state = &mut ctx.accounts.game_state;
        let betting_end = state.current_round_start + state.betting_period;
        require!(
            clock.unix_timestamp < betting_end,
            BettingError::BettingClosed
        );
        require!(!state.ai_prediction_set, BettingError::AiPredictionAlreadySet);

        state.ai_prediction = ai_prediction;
        state.ai_prediction_set = true;
        Ok(())
    }

    pub fn finish_round(ctx: Context<FinishRound>, actual_price: u64) -> Result<()> {
        require!(actual_price > 0, BettingError::InvalidPrediction);

        let clock = Clock::get()?;
        let state = &mut ctx.accounts.game_state;
        let result_time = state.current_round_start + state.betting_period + state.result_delay;
        require!(
            clock.unix_timestamp >= result_time,
            BettingError::ResultNotReady
        );

        let pool = state.prize_pool;
        let fee = pool.saturating_mul(FEE_BPS) / 10_000;
        let distributable = pool.saturating_sub(fee);

        // Pay fee to authority if any
        if fee > 0 {
            **state.to_account_info().try_borrow_mut_lamports()? -= fee;
            **ctx
                .accounts
                .authority
                .to_account_info()
                .try_borrow_mut_lamports()? += fee;
        }

        // remaining_accounts holds bet accounts AND player wallets (payout
        // targets). Only accounts owned by this program with the Bet
        // discriminator are treated as bets; everything else is skipped.
        let mut entries: Vec<(Pubkey, u64, u64)> = Vec::new(); // (player, amount, predicted)
        for acc in ctx.remaining_accounts.iter() {
            if acc.owner != ctx.program_id {
                continue;
            }
            let data = acc.try_borrow_data()?;
            if data.len() < 8 || data[..8] != Bet::DISCRIMINATOR[..] {
                continue;
            }
            let bet = Bet::try_deserialize(&mut &data[..])
                .map_err(|_| error!(BettingError::InvalidBetAccount))?;
            require!(bet.round == state.round_number, BettingError::WrongRound);
            entries.push((bet.player, bet.amount, bet.predicted_price));
        }
        require!(!entries.is_empty(), BettingError::NoBets);

        let ai_prediction = if state.ai_prediction_set {
            Some(state.ai_prediction)
        } else {
            None
        };
        let bets: Vec<(u64, u64)> = entries.iter().map(|e| (e.1, e.2)).collect();
        let outcome = resolve_round(&bets, actual_price, ai_prediction, distributable);

        let mut paid_total: u64 = 0;
        for (idx, share) in outcome.payouts.iter() {
            let player = entries[*idx].0;
            let player_info = ctx
                .remaining_accounts
                .iter()
                .find(|a| a.key() == player && a.is_writable)
                .ok_or(error!(BettingError::WinnerAccountMissing))?;
            **state.to_account_info().try_borrow_mut_lamports()? -= *share;
            **player_info.try_borrow_mut_lamports()? += *share;
            paid_total = paid_total.saturating_add(*share);
        }

        // If the AI won, the whole 98% stays in the game account (and any
        // rounding dust) until the admin starts the next round via start_round.
        let carry_over = distributable.saturating_sub(paid_total);
        if outcome.ai_won {
            msg!(
                "AI prediction was closest; {} lamports remain in prize pool",
                carry_over
            );
        }

        let round_number = state.round_number;
        state.total_bets = 0;
        state.prize_pool = carry_over;
        state.ai_prediction = 0;
        state.ai_prediction_set = false;

        emit!(RoundResolved {
            round_number,
            actual_price,
            total_prize_pool: pool,
        });

        Ok(())
    }

    /// Manually begin the next round after the previous one has been settled
    /// (or its finish window has been reached with no open bets left).
    pub fn start_round(ctx: Context<AdminOnly>) -> Result<()> {
        let clock = Clock::get()?;
        let state = &mut ctx.accounts.game_state;
        let result_time = state.current_round_start + state.betting_period + state.result_delay;
        require!(
            clock.unix_timestamp >= result_time,
            BettingError::ResultNotReady
        );
        require!(state.total_bets == 0, BettingError::RoundNotSettled);

        state.round_number = state.round_number.checked_add(1).unwrap();
        state.current_round_start = clock.unix_timestamp;
        state.total_bets = 0;
        state.ai_prediction = 0;
        state.ai_prediction_set = false;
        // prize_pool kept — may hold carry-over from a prior finish_round

        emit!(NewRoundStarted {
            round_number: state.round_number,
            start_time: state.current_round_start,
            end_time: state.current_round_start + state.betting_period,
        });

        Ok(())
    }

    pub fn reset_round(ctx: Context<AdminOnly>) -> Result<()> {
        let clock = Clock::get()?;
        let state = &mut ctx.accounts.game_state;

        // Refund is out of scope for reset in this MVP — admin should finish properly.
        // Reset timers and clear AI prediction / counters (pool stays until finish).
        state.current_round_start = clock.unix_timestamp;
        state.total_bets = 0;
        state.ai_prediction = 0;
        state.ai_prediction_set = false;

        emit!(NewRoundStarted {
            round_number: state.round_number,
            start_time: state.current_round_start,
            end_time: state.current_round_start + state.betting_period,
        });

        Ok(())
    }

    pub fn set_betting_period(ctx: Context<AdminOnly>, new_period: i64) -> Result<()> {
        require!(
            new_period >= MIN_BETTING_PERIOD,
            BettingError::BettingPeriodTooShort
        );
        ctx.accounts.game_state.betting_period = new_period;
        Ok(())
    }

    pub fn set_result_delay(ctx: Context<AdminOnly>, new_delay: i64) -> Result<()> {
        require!(
            new_delay >= MIN_RESULT_DELAY,
            BettingError::ResultDelayTooShort
        );
        ctx.accounts.game_state.result_delay = new_delay;
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + GameState::INIT_SPACE,
        seeds = [b"game"],
        bump
    )]
    pub game_state: Account<'info, GameState>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(predicted_price: u64, bet_index: u8, amount: u64)]
pub struct PlaceBet<'info> {
    #[account(mut)]
    pub player: Signer<'info>,
    #[account(
        mut,
        seeds = [b"game"],
        bump = game_state.bump
    )]
    pub game_state: Account<'info, GameState>,
    #[account(
        init,
        payer = player,
        space = 8 + Bet::INIT_SPACE,
        seeds = [
            b"bet",
            game_state.round_number.to_le_bytes().as_ref(),
            player.key().as_ref(),
            &[bet_index]
        ],
        bump
    )]
    pub bet: Account<'info, Bet>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    pub authority: Signer<'info>,
    #[account(
        mut,
        seeds = [b"game"],
        bump = game_state.bump,
        has_one = authority @ BettingError::Unauthorized
    )]
    pub game_state: Account<'info, GameState>,
}

#[derive(Accounts)]
pub struct FinishRound<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        mut,
        seeds = [b"game"],
        bump = game_state.bump,
        has_one = authority @ BettingError::Unauthorized
    )]
    pub game_state: Account<'info, GameState>,
}

#[account]
#[derive(InitSpace)]
pub struct GameState {
    pub authority: Pubkey,
    pub betting_period: i64,
    pub result_delay: i64,
    pub round_number: u64,
    pub current_round_start: i64,
    pub total_bets: u64,
    pub prize_pool: u64,
    pub ai_prediction: u64,
    pub ai_prediction_set: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Bet {
    pub player: Pubkey,
    pub amount: u64,
    pub predicted_price: u64,
    pub round: u64,
    pub bump: u8,
}

#[event]
pub struct BetPlaced {
    pub round_number: u64,
    pub player: Pubkey,
    pub amount: u64,
    pub predicted_price: u64,
}

#[event]
pub struct NewRoundStarted {
    pub round_number: u64,
    pub start_time: i64,
    pub end_time: i64,
}

#[event]
pub struct RoundResolved {
    pub round_number: u64,
    pub actual_price: u64,
    pub total_prize_pool: u64,
}

#[error_code]
pub enum BettingError {
    #[msg("Betting period is too short")]
    BettingPeriodTooShort,
    #[msg("Result delay is too short")]
    ResultDelayTooShort,
    #[msg("Invalid prediction price")]
    InvalidPrediction,
    #[msg("Bet amount is below minimum (0.1 SOL)")]
    BetTooSmall,
    #[msg("Betting window is closed")]
    BettingClosed,
    #[msg("AI prediction already set for this round")]
    AiPredictionAlreadySet,
    #[msg("Result time has not been reached yet")]
    ResultNotReady,
    #[msg("Unauthorized")]
    Unauthorized,
    #[msg("No bets in this round")]
    NoBets,
    #[msg("Invalid bet account data")]
    InvalidBetAccount,
    #[msg("Bet belongs to a different round")]
    WrongRound,
    #[msg("Winner player account missing in remaining accounts")]
    WinnerAccountMissing,
    #[msg("Too many bets for this player in the round")]
    TooManyBets,
    #[msg("Current round still has bets; finish it before starting the next")]
    RoundNotSettled,
}

#[cfg(test)]
mod tests {
    use super::*;

    const SOL: u64 = 1_000_000_000;

    #[test]
    fn player_closer_than_ai_wins_whole_pot() {
        let bets = [(SOL, 100_500), (SOL, 99_000)];
        let r = resolve_round(&bets, 100_000, Some(101_000), 1_960_000_000);
        assert_eq!(r, RoundOutcome { ai_won: false, payouts: vec![(0, 1_960_000_000)] });
    }

    #[test]
    fn ai_closer_than_every_player_nobody_wins() {
        let bets = [(SOL, 100_500), (SOL, 99_000)];
        let r = resolve_round(&bets, 100_000, Some(100_100), 1_960_000_000);
        assert_eq!(r, RoundOutcome { ai_won: true, payouts: vec![] });
    }

    #[test]
    fn tie_between_ai_and_player_goes_to_player() {
        let bets = [(SOL, 100_200)];
        let r = resolve_round(&bets, 100_000, Some(99_800), 980_000_000);
        assert_eq!(r, RoundOutcome { ai_won: false, payouts: vec![(0, 980_000_000)] });
    }

    #[test]
    fn tied_players_split_pro_rata_to_stake() {
        // both 100 away; stakes 1 SOL and 3 SOL
        let bets = [(SOL, 100_100), (3 * SOL, 99_900), (SOL, 105_000)];
        let r = resolve_round(&bets, 100_000, Some(100_500), 4_000);
        assert_eq!(r, RoundOutcome { ai_won: false, payouts: vec![(0, 1_000), (1, 3_000)] });
    }

    #[test]
    fn no_ai_prediction_means_players_only() {
        let bets = [(SOL, 90_000), (SOL, 120_000)];
        let r = resolve_round(&bets, 100_000, None, 1_000);
        assert_eq!(r, RoundOutcome { ai_won: false, payouts: vec![(0, 1_000)] });
    }

    #[test]
    fn exact_ai_hit_beats_players() {
        let bets = [(SOL, 100_001)];
        let r = resolve_round(&bets, 100_000, Some(100_000), 1_000);
        assert!(r.ai_won);
    }

    #[test]
    fn large_pool_does_not_overflow() {
        let bets = [(u64::MAX / 2, 1), (u64::MAX / 2, 1)];
        let r = resolve_round(&bets, 1, None, u64::MAX - 1);
        assert_eq!(r.payouts.len(), 2);
        assert_eq!(r.payouts[0].1, (u64::MAX - 1) / 2);
    }

    #[test]
    fn no_bets_no_payouts() {
        let r = resolve_round(&[], 100_000, Some(1), 1_000);
        assert_eq!(r, RoundOutcome { ai_won: false, payouts: vec![] });
    }
}
