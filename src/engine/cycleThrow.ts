/** A short offhand menu tap fires on release. A long hold belongs exclusively to pause.
 * Keep the shoulder gesture independent of the throttle on the other hand. */
export class CycleThrow {
  held = false;
  private closed = false;
  private tapping = false;

  reset() {
    this.held = this.closed = this.tapping = false;
  }

  sample(enabled: boolean, squeeze: number, behind: boolean, menuDown: boolean,
    menuStarted: boolean, menuExpired: boolean) {
    const closed = squeeze > (this.closed ? .35 : .6);
    const grab = enabled && !this.closed && closed && behind;
    this.closed = closed;
    if (!enabled) {
      this.held = this.tapping = false;
      return false;
    }
    if (menuStarted) this.tapping = true;
    if (menuExpired) this.tapping = false;
    const fire = (this.tapping && !menuDown) || (this.held && !closed);
    if (!menuDown || fire) this.tapping = false;
    this.held = !fire && (this.held || grab);
    return fire;
  }
}
