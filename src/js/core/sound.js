(function (SK) {
  "use strict";

  var volume = 50;
  var context = null;

  /** Exact values from the §6 table; per-sound. */
  var TABLE = {
    key: {
      type: "triangle",
      freqFrom: 1400,
      freqTo: 700,
      freqTime: 0.03,
      attack: 0.25,
      decay: 0.04,
      stop: 0.05
    },
    error: {
      type: "triangle",
      freqFrom: 220,
      freqTo: 150,
      freqTime: 0.18,
      attack: 0.5,
      decay: 0.2,
      stop: 0.21
    }
  };

  /** 0–100; anything that is not a number in that range is ignored. Start value 50. */
  function setVolume(percent) {
    if (typeof percent === "number" && percent === percent && isFinite(percent) && percent >= 0 && percent <= 100) {
      volume = percent;
    }
  }

  /** Plays "key" or "error". Never throws; no sound at volume 0, unknown name or without window.AudioContext. */
  function play(name) {
    try {
      if (name !== "key" && name !== "error") {
        return;
      }
      if (volume <= 0) {
        return;
      }
      if (typeof window.AudioContext !== "function") {
        return;
      }
      if (context === null) {
        context = new window.AudioContext();
      }
      if (context.state === "suspended") {
        try {
          var resumed = context.resume();
          if (resumed !== null && typeof resumed.catch === "function") {
            resumed.catch(function () {});
          }
        } catch (ignored) {
          // A rejected or unavailable resume() must never break play.
        }
      }
      var spec = TABLE[name];
      var t = context.currentTime;
      var v = volume / 100;
      var osc = context.createOscillator();
      var gain = context.createGain();
      osc.type = spec.type;
      osc.frequency.setValueAtTime(spec.freqFrom, t);
      osc.frequency.exponentialRampToValueAtTime(spec.freqTo, t + spec.freqTime);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(spec.attack * v, t + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + spec.decay);
      osc.connect(gain);
      gain.connect(context.destination);
      osc.start(t);
      osc.stop(t + spec.stop);
    } catch (ignored) {
      // play never throws.
    }
  }

  SK.sound = {
    setVolume: setVolume,
    play: play
  };
})(window.SK = window.SK || {});
