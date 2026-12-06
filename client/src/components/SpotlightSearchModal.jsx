import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LuSearch, LuX } from "react-icons/lu";
import "./SpotlightSearchModal.css";

/**
 * Centered Spotlight / Command-Palette Search Modal
 * - Triggered by Cmd+K on macOS or Ctrl+K on Windows/Linux (strictly OS-aware)
 * - Smooth entrance & exit animations with dimmed frosted backdrop
 * - Filter suggestions strictly match the exact width of the search input box
 * - Closes smoothly on ESC key or clicking outside the search box
 */
export default function SpotlightSearchModal({
  isOpen,
  onClose,
  searchQuery,
  onSearchChange,
  onClear,
  placeholder = "Search...",
  resultCount,
  onKeyDown,
  renderResults,
  ariaLabel = "Spotlight search",
}) {
  const [isMounted, setIsMounted] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const inputRef = useRef(null);
  const closeTimerRef = useRef(null);
  const previousFocusRef = useRef(null);

  // Manage mount / unmount with smooth exit animation
  useEffect(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (isOpen) {
      previousFocusRef.current = document.activeElement;
      setIsClosing(false);
      setIsMounted(true);
    } else if (isMounted) {
      setIsClosing(true);
      closeTimerRef.current = setTimeout(() => {
        setIsMounted(false);
        setIsClosing(false);
        closeTimerRef.current = null;
        if (
          previousFocusRef.current &&
          typeof previousFocusRef.current.focus === "function" &&
          document.contains(previousFocusRef.current)
        ) {
          previousFocusRef.current.focus({ preventScroll: true });
        }
      }, 125);
    }

    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [isOpen, isMounted]);

  // Auto-focus input when opened
  useEffect(() => {
    if (isOpen && isMounted && !isClosing) {
      const raf = requestAnimationFrame(() => {
        inputRef.current?.focus({ preventScroll: true });
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [isOpen, isMounted, isClosing]);

  // Lock body scroll while open
  useEffect(() => {
    if (!isMounted) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isMounted]);

  // Capture ESC key globally while modal is open so it clears input and closes smoothly
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (typeof onClear === "function") {
          onClear();
        } else if (typeof onSearchChange === "function") {
          onSearchChange("");
        }
        onClose();
      }
    };
    window.addEventListener("keydown", handleEsc, true);
    return () => window.removeEventListener("keydown", handleEsc, true);
  }, [isOpen, onClose, onClear, onSearchChange]);

  if (!isMounted || typeof document === "undefined") return null;

  const hasQuery = Boolean(searchQuery && searchQuery.trim().length > 0);
  const suggestionsNode = hasQuery && renderResults ? renderResults() : null;

  return createPortal(
    <div
      className={`mz-spotlight-overlay ${isClosing ? "is-closing" : "is-open"}`}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`mz-spotlight-container ${isClosing ? "is-closing" : "is-open"}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Main Floating Search Input Box */}
        <div className="mz-spotlight-bar">
          <LuSearch className="mz-spotlight-icon" size={19} aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className="mz-spotlight-input"
            placeholder={placeholder}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
                return;
              }
              if (onKeyDown) onKeyDown(e);
            }}
            aria-label={ariaLabel}
            autoComplete="off"
            spellCheck="false"
          />

          <div className="mz-spotlight-actions">
            {hasQuery && typeof resultCount === "number" && (
              <span className="mz-spotlight-count">
                {resultCount} {resultCount === 1 ? "result" : "results"}
              </span>
            )}
            {searchQuery && (
              <button
                type="button"
                className="mz-spotlight-clear-btn"
                onClick={() => {
                  if (onClear) onClear();
                  else onSearchChange("");
                  inputRef.current?.focus();
                }}
                title="Clear search"
                aria-label="Clear search"
              >
                <LuX size={14} />
              </button>
            )}
            <button
              type="button"
              className="mz-spotlight-esc-btn"
              onClick={onClose}
              title="Close search (ESC)"
              aria-label="Close search"
            >
              ESC
            </button>
          </div>
        </div>

        {/* Filter Suggestions Panel — strictly matches the exact input search box width */}
        {suggestionsNode && (
          <div className="mz-spotlight-suggestions">{suggestionsNode}</div>
        )}
      </div>
    </div>,
    document.body
  );
}
