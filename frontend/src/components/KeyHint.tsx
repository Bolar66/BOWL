// A key hint in the corner of a button. Shown only on devices with a mouse or touchpad (CSS: pointer: fine),
// so the look on a phone does not change. Screen readers get the key from the button's aria-keyshortcuts
// attribute, so the hint itself is hidden from them.
export default function KeyHint({ k }: { k: number }) {
  return <kbd className="key-hint" aria-hidden="true">{k}</kbd>;
}
