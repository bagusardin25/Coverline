/** The round handle on every line you can drag, on the figure and on a photo. */
export function KnobFace({ colour }: { colour: string }) {
  return (
    <span className="grid size-[26px] place-items-center rounded-full border-[1.5px] bg-white shadow-[0_1px_6px_rgb(23_33_29/0.18)] transition-transform duration-300 hover:scale-110" style={{ borderColor: colour }}>
      <svg viewBox="0 0 10 14" className="h-[11px]" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"><path d="M2 5L5 2L8 5M2 9L5 12L8 9" /></svg>
    </span>
  );
}
