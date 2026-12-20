import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

const REVEAL_INTERVAL_MS = 180;
const HIDE_INTERVAL_MS = 120;
const CHAR_STAGGER_S = 0.05;

export interface PasswordRevealInputProps
  extends Omit<React.ComponentProps<"input">, "type"> {
  wrapperClassName?: string;
}

type DisplayChar = { char: string; key: string };

/**
 * Password field with embedded reveal toggle and one-by-one reveal/hide animation.
 */
export const PasswordRevealInput = React.forwardRef<HTMLInputElement, PasswordRevealInputProps>(
  ({ className, wrapperClassName, disabled, id, value, defaultValue, onChange, ...props }, ref) => {
    const inputRef = React.useRef<HTMLInputElement>(null);
    React.useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);

    const [revealed, setRevealed] = React.useState(false);
    const [animating, setAnimating] = React.useState(false);
    const [displayChars, setDisplayChars] = React.useState<DisplayChar[]>([]);
    const animationTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

    const passwordValue = String(value ?? defaultValue ?? "");

    const clearAnimation = React.useCallback(() => {
      if (animationTimerRef.current) {
        clearInterval(animationTimerRef.current);
        animationTimerRef.current = null;
      }
    }, []);

    React.useEffect(() => clearAnimation, [clearAnimation]);

    const runCharacterSequence = React.useCallback(
      (
        getCharAt: (index: number) => string,
        intervalMs: number,
        onComplete: () => void,
      ) => {
        clearAnimation();
        setAnimating(true);
        setDisplayChars([]);

        let index = 0;
        animationTimerRef.current = setInterval(() => {
          if (index < passwordValue.length) {
            const char = getCharAt(index);
            setDisplayChars((prev) => [
              ...prev,
              { char, key: `${index}-${char}-${prev.length}` },
            ]);
            index += 1;
          } else {
            clearAnimation();
            setAnimating(false);
            setDisplayChars([]);
            onComplete();
          }
        }, intervalMs);
      },
      [clearAnimation, passwordValue.length],
    );

    const revealPasswordOneByOne = React.useCallback(() => {
      if (passwordValue.length === 0) {
        setRevealed(true);
        return;
      }

      runCharacterSequence(
        (i) => passwordValue[i] ?? "",
        REVEAL_INTERVAL_MS,
        () => setRevealed(true),
      );
    }, [passwordValue, runCharacterSequence]);

    const hidePasswordOneByOne = React.useCallback(() => {
      if (passwordValue.length === 0) {
        setRevealed(false);
        return;
      }

      runCharacterSequence(
        () => "•",
        HIDE_INTERVAL_MS,
        () => setRevealed(false),
      );
    }, [passwordValue.length, runCharacterSequence]);

    const handleToggle = () => {
      if (disabled || animating) return;

      const reduceMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (reduceMotion) {
        clearAnimation();
        setDisplayChars([]);
        setAnimating(false);
        setRevealed((r) => !r);
        return;
      }

      if (revealed) {
        hidePasswordOneByOne();
      } else {
        revealPasswordOneByOne();
      }
    };

    const showAnimatedLayer = animating;

    return (
      <div
        className={cn(
          "password-reveal-field",
          disabled && "password-reveal-field--disabled",
          animating && "password-reveal-field--animating",
          wrapperClassName,
        )}
      >
        <div className="password-reveal-field__input-wrap">
          {showAnimatedLayer ? (
            <div className="password-reveal-field__display" aria-hidden>
              {displayChars.map((item, index) => (
                <span
                  key={item.key}
                  className="password-reveal-field__char"
                  style={{ animationDelay: `${index * CHAR_STAGGER_S}s` }}
                >
                  {item.char}
                </span>
              ))}
            </div>
          ) : null}

          <input
            ref={inputRef}
            id={id}
            type={revealed ? "text" : "password"}
            disabled={disabled}
            readOnly={animating}
            value={value}
            defaultValue={defaultValue}
            onChange={onChange}
            className={cn(
              "password-reveal-field__input",
              showAnimatedLayer && "password-reveal-field__input--animating",
              className,
            )}
            {...props}
          />
        </div>

        <button
          type="button"
          disabled={disabled || animating}
          className="password-reveal-field__toggle"
          onClick={handleToggle}
          aria-label={revealed ? "Hide password" : "Show password"}
          aria-pressed={revealed}
          aria-controls={id}
          aria-busy={animating}
          tabIndex={disabled ? -1 : 0}
        >
          {revealed ? (
            <EyeOff className="h-4 w-4" aria-hidden />
          ) : (
            <Eye className="h-4 w-4" aria-hidden />
          )}
        </button>

        <span className="sr-only" aria-live="polite">
          {animating
            ? revealed
              ? "Hiding password"
              : "Revealing password"
            : revealed
              ? "Password visible"
              : "Password hidden"}
        </span>
      </div>
    );
  },
);

PasswordRevealInput.displayName = "PasswordRevealInput";
