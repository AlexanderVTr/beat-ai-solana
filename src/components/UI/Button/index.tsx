'use client'

import { ButtonHTMLAttributes, forwardRef, useRef, useState } from 'react'
import classNames from 'classnames'
import styles from './styles.module.scss'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary'
  size?: 'sm' | 'md' | 'lg'
  isLoading?: boolean
  loadingText?: string
  leftIcon?: React.ReactNode
  rightIcon?: React.ReactNode
  isFullWidth?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'primary',
      size = 'md',
      isLoading,
      loadingText,
      leftIcon,
      rightIcon,
      isFullWidth,
      children,
      onMouseMove,
      ...props
    },
    ref,
  ) => {
    const buttonRef = useRef<HTMLButtonElement>(null)
    const [coords, setCoords] = useState({ x: 0, y: 0 })

    const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
      if (buttonRef.current) {
        const rect = buttonRef.current.getBoundingClientRect()
        setCoords({
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        })
      }
      onMouseMove?.(e)
    }

    const buttonText = isLoading ? loadingText || 'Loading...' : children

    return (
      <button
        ref={(node) => {
          if (typeof ref === 'function') {
            ref(node)
          } else if (ref) {
            ;(ref as React.MutableRefObject<HTMLButtonElement | null>).current =
              node
          }
          ;(
            buttonRef as React.MutableRefObject<HTMLButtonElement | null>
          ).current = node
        }}
        className={classNames(
          styles.base,
          styles[variant],
          styles[size],
          isLoading && styles.loading,
          isFullWidth && styles.fullWidth,
          className,
        )}
        disabled={isLoading || props.disabled}
        onMouseMove={handleMouseMove}
        style={
          {
            '--highlight-x': `${coords.x}px`,
            '--highlight-y': `${coords.y}px`,
          } as React.CSSProperties
        }
        {...props}>
        {isLoading && (
          <span className={styles.spinner}>
            <svg viewBox='0 0 24 24'>
              <circle
                cx='12'
                cy='12'
                r='10'
                fill='none'
                stroke='currentColor'
                strokeWidth='4'
              />
            </svg>
          </span>
        )}
        {!isLoading && leftIcon && (
          <span className={styles.leftIcon}>{leftIcon}</span>
        )}
        <span className={styles.content}>{buttonText}</span>
        {!isLoading && rightIcon && (
          <span className={styles.rightIcon}>{rightIcon}</span>
        )}
      </button>
    )
  },
)

Button.displayName = 'Button'
