const cache = new Map();

export default class Sound {
  static MAIN_BUNDLE = '';
  static setCategory() {}

  constructor(name, _bundle, onReady) {
    let audio = cache.get(name);
    if (!audio) {
      audio = new Audio(`/sounds/${name}`);
      cache.set(name, audio);
    }
    this.audio = audio;
    setTimeout(() => onReady?.(null), 0);
  }

  play(done) {
    this.audio.currentTime = 0;
    this.audio.play().catch(() => {}).then(() => done?.(true));
  }

  release() {}
}
