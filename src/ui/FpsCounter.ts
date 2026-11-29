/** Viser bilder per sekund og litt teknisk info oppe i hjørnet. */
export class FpsCounter {
  private el: HTMLDivElement;
  private frames = 0;
  private elapsed = 0;
  fps = 0;

  constructor(private readonly extra: () => string = () => '') {
    this.el = document.createElement('div');
    this.el.className = 'fps';
    document.body.appendChild(this.el);
  }

  setVisible(visible: boolean): void {
    this.el.classList.toggle('hidden', !visible);
  }

  update(frameDt: number): void {
    this.frames++;
    this.elapsed += frameDt;
    if (this.elapsed >= 0.5) {
      this.fps = Math.round(this.frames / this.elapsed);
      this.frames = 0;
      this.elapsed = 0;
      const info = this.extra();
      this.el.textContent = `${this.fps} FPS${info ? `\n${info}` : ''}`;
    }
  }
}
