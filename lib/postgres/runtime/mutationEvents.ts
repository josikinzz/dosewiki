type CommittedMutationListener = (name: string) => void;

const listeners = new Set<CommittedMutationListener>();

export function onCommittedMutation(listener: CommittedMutationListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyCommittedMutation(name: string): void {
  for (const listener of listeners) {
    try {
      listener(name);
    } catch (error) {
      console.error(`postgres: a committed-mutation listener failed for ${name}`, error);
    }
  }
}
