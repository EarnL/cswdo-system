const requests = new Set();
const listeners = new Set();
let sequence = 0;

export const subscribeToRequests = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const getPendingRequests = () => requests.size;
const emit = () => listeners.forEach((listener) => listener());
export function beginRequest() {
  const id = ++sequence;
  requests.add(id);
  emit();
  return id;
}
export function endRequest(id) {
  if (requests.delete(id)) emit();
}
