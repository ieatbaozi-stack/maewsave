import type { KeyboardEvent } from "react";

export function resolveRadioKeyIndex(
  currentIndex: number,
  count: number,
  key: string,
): number | null {
  if (count <= 0) {
    return null;
  }
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return currentIndex < 0 ? 0 : (currentIndex + 1) % count;
    case "ArrowLeft":
    case "ArrowUp":
      return currentIndex < 0 ? count - 1 : (currentIndex - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

export function getActiveRadioIndex(
  values: readonly string[],
  selectedValue: string,
): number {
  const idx = values.indexOf(selectedValue);
  return idx >= 0 ? idx : 0;
}

export function handleRadioGroupKeyDown(
  event: KeyboardEvent<HTMLDivElement>,
  selectedValue: string,
  onSelect: (nextValue: string) => void,
): void {
  const radios = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(
      '[role="radio"]:not(:disabled)',
    ),
  );
  if (radios.length === 0) {
    return;
  }

  const focusedIndex = radios.findIndex(
    (radio) => radio === document.activeElement,
  );
  const currentIndex =
    focusedIndex >= 0
      ? focusedIndex
      : radios.findIndex(
          (radio) => (radio.dataset.radioValue ?? "") === selectedValue,
        );

  const nextIndex = resolveRadioKeyIndex(currentIndex, radios.length, event.key);
  if (nextIndex === null) {
    return;
  }

  const nextRadio = radios[nextIndex];
  if (!nextRadio) {
    return;
  }

  event.preventDefault();
  onSelect(nextRadio.dataset.radioValue ?? "");
  nextRadio.focus();
}
