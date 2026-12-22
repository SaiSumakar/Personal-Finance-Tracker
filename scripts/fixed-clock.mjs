// For checks: moves the clock to `at` (still ticking), so fixture dates stay in the past whenever the checks run.
// Not a check itself (no "check-" prefix). Import it before anything reads the date.
export function setClock(at) {
  const RealDate = Date;
  const offset = new RealDate(at).getTime() - RealDate.now();
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [RealDate.now() + offset]));
    }
    static now() {
      return RealDate.now() + offset;
    }
  };
}
