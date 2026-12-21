export interface DemoButtonProps {
  onLoad: () => void;
  loaded: boolean;
  label?: string;
}

/** Loads the built-in synthetic Taff Valley Services data. */
export function DemoButton({ onLoad, loaded, label = 'Load Taff Valley Services demo data' }: DemoButtonProps) {
  return (
    <button type="button" className="btn btn-primary" onClick={onLoad} aria-pressed={loaded}>
      {loaded ? 'Reload demo data' : label}
    </button>
  );
}
