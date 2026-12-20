// A single toast at a time, e.g. "Deleted “Dinner”. Undo".
let current = null;
let timer = null;
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());

export function showToast({ message, action, duration = 6000 }) {
  clearTimeout(timer);
  current = { id: Date.now(), message, action };
  emit();
  timer = setTimeout(dismissToast, duration);
}

export function dismissToast() {
  clearTimeout(timer);
  current = null;
  emit();
}

export const toastStore = {
  subscribe(l) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => current,
};
