/**
 * Program IDL type for btc_betting, in the camelCase form Anchor generates
 * (mirrors src/idl/btc_betting.json). Replace with target/types/btc_betting.ts
 * after `anchor build`.
 */
export type BtcBetting = {
  "address": "A2qZcwA27WLJNGBHPtq1XM2dNy8TvSV3PK7oLjcxoDV8",
  "metadata": {
    "name": "btc_betting",
    "version": "0.1.0",
    "spec": "0.1.0"
  },
  "instructions": [
    {
      "name": "initialize",
      "discriminator": [
        175,
        175,
        109,
        31,
        13,
        152,
        155,
        237
      ],
      "accounts": [
        {
          "name": "authority",
          "writable": true,
          "signer": true
        },
        {
          "name": "gameState",
          "writable": true
        },
        { "name": "systemProgram", "address": "11111111111111111111111111111111" }
      ],
      "args": [
        {
          "name": "bettingPeriod",
          "type": "i64"
        },
        {
          "name": "resultDelay",
          "type": "i64"
        }
      ]
    },
    {
      "name": "placeBet",
      "discriminator": [
        222,
        62,
        67,
        220,
        63,
        166,
        126,
        33
      ],
      "accounts": [
        {
          "name": "player",
          "writable": true,
          "signer": true
        },
        {
          "name": "gameState",
          "writable": true
        },
        {
          "name": "bet",
          "writable": true
        },
        { "name": "systemProgram", "address": "11111111111111111111111111111111" }
      ],
      "args": [
        {
          "name": "predictedPrice",
          "type": "u64"
        },
        {
          "name": "betIndex",
          "type": "u8"
        },
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "setAiPrediction",
      "discriminator": [
        168,
        117,
        242,
        101,
        84,
        239,
        90,
        97
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true
        },
        {
          "name": "gameState",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "aiPrediction",
          "type": "u64"
        }
      ]
    },
    {
      "name": "finishRound",
      "discriminator": [
        23,
        104,
        163,
        186,
        110,
        225,
        11,
        242
      ],
      "accounts": [
        {
          "name": "authority",
          "writable": true,
          "signer": true
        },
        {
          "name": "gameState",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "actualPrice",
          "type": "u64"
        }
      ]
    },
    {
      "name": "startRound",
      "discriminator": [
        144,
        144,
        43,
        7,
        193,
        42,
        217,
        215
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true
        },
        {
          "name": "gameState",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "resetRound",
      "discriminator": [
        199,
        184,
        226,
        203,
        15,
        56,
        59,
        113
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true
        },
        {
          "name": "gameState",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "setBettingPeriod",
      "discriminator": [
        206,
        42,
        117,
        122,
        106,
        138,
        191,
        23
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true
        },
        {
          "name": "gameState",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "newPeriod",
          "type": "i64"
        }
      ]
    },
    {
      "name": "setResultDelay",
      "discriminator": [
        116,
        46,
        46,
        61,
        203,
        206,
        98,
        181
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true
        },
        {
          "name": "gameState",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "newDelay",
          "type": "i64"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "bet",
      "discriminator": [
        147,
        23,
        35,
        59,
        15,
        75,
        155,
        32
      ]
    },
    {
      "name": "gameState",
      "discriminator": [
        144,
        94,
        208,
        172,
        248,
        99,
        134,
        120
      ]
    }
  ],
  "events": [
    {
      "name": "betPlaced",
      "discriminator": [
        88,
        88,
        145,
        226,
        126,
        206,
        32,
        0
      ]
    },
    {
      "name": "newRoundStarted",
      "discriminator": [
        221,
        75,
        46,
        241,
        212,
        127,
        1,
        184
      ]
    },
    {
      "name": "roundResolved",
      "discriminator": [
        204,
        146,
        253,
        187,
        8,
        61,
        75,
        29
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "bettingPeriodTooShort",
      "msg": "Betting period is too short"
    },
    {
      "code": 6001,
      "name": "resultDelayTooShort",
      "msg": "Result delay is too short"
    },
    {
      "code": 6002,
      "name": "invalidPrediction",
      "msg": "Invalid prediction price"
    },
    {
      "code": 6003,
      "name": "betTooSmall",
      "msg": "Bet amount is below minimum (0.1 SOL)"
    },
    {
      "code": 6004,
      "name": "bettingClosed",
      "msg": "Betting window is closed"
    },
    {
      "code": 6005,
      "name": "aiPredictionAlreadySet",
      "msg": "AI prediction already set for this round"
    },
    {
      "code": 6006,
      "name": "resultNotReady",
      "msg": "Result time has not been reached yet"
    },
    {
      "code": 6007,
      "name": "unauthorized",
      "msg": "Unauthorized"
    },
    {
      "code": 6008,
      "name": "noBets",
      "msg": "No bets in this round"
    },
    {
      "code": 6009,
      "name": "invalidBetAccount",
      "msg": "Invalid bet account data"
    },
    {
      "code": 6010,
      "name": "wrongRound",
      "msg": "Bet belongs to a different round"
    },
    {
      "code": 6011,
      "name": "winnerAccountMissing",
      "msg": "Winner player account missing in remaining accounts"
    },
    {
      "code": 6012,
      "name": "tooManyBets",
      "msg": "Too many bets for this player in the round"
    },
    {
      "code": 6013,
      "name": "roundNotSettled",
      "msg": "Current round still has bets; finish it before starting the next"
    }
  ],
  "types": [
    {
      "name": "bet",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "player",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "predictedPrice",
            "type": "u64"
          },
          {
            "name": "round",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "gameState",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "authority",
            "type": "pubkey"
          },
          {
            "name": "bettingPeriod",
            "type": "i64"
          },
          {
            "name": "resultDelay",
            "type": "i64"
          },
          {
            "name": "roundNumber",
            "type": "u64"
          },
          {
            "name": "currentRoundStart",
            "type": "i64"
          },
          {
            "name": "totalBets",
            "type": "u64"
          },
          {
            "name": "prizePool",
            "type": "u64"
          },
          {
            "name": "aiPrediction",
            "type": "u64"
          },
          {
            "name": "aiPredictionSet",
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "betPlaced",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "roundNumber",
            "type": "u64"
          },
          {
            "name": "player",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "predictedPrice",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "newRoundStarted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "roundNumber",
            "type": "u64"
          },
          {
            "name": "startTime",
            "type": "i64"
          },
          {
            "name": "endTime",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "roundResolved",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "roundNumber",
            "type": "u64"
          },
          {
            "name": "actualPrice",
            "type": "u64"
          },
          {
            "name": "totalPrizePool",
            "type": "u64"
          }
        ]
      }
    }
  ]
}
