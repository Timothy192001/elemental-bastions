Gemini's suggested hooks:
1. private music = new MusicBus(() => this.audio.getContext())  -- add getContext(): AudioContext | null { return this.ctx } to AudioBus (preferred over the unsafe cast Gemini offered).
2. Match start: this.music.start(this.element)
3. shatter(id): this.music.stinger('coreLost')
4. showEnd(win): this.music.stinger(win ? 'win' : 'lose'); this.music.stop()
5. #mute toggle: this.music.setMuted(muted)
Cost per Gemini: max ~33 nodes, 10 sources (2 continuous + 8 scheduled voices), setInterval 100 ms with 240 ms lookahead.
Gemini couldn't verify: the AudioBus ctx access, exact game.ts spots, or real mobile playback and balance.
