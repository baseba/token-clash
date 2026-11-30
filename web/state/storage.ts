function guarded(area: () => Storage) {
  return {
    getItem(key: string): string | null {
      try {
        return area().getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key: string, value: string | null): boolean {
      try {
        if (value == null) area().removeItem(key);
        else area().setItem(key, value);
        return true;
      } catch {
        return false;
      }
    },
  };
}

export const storage = guarded(() => localStorage);

export const tabStorage = guarded(() => sessionStorage);
