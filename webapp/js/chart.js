/**
 * Minimal dependency-free canvas line chart for blink-rate history.
 * Draws the healthy zone as a band and the user's rate as a line.
 */
export class RateChart {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.points = []; // { t: seconds since session start, bpm }
    this.threshold = 11;
    this.maxBpm = 25;
  }

  add(tSeconds, bpm) {
    this.points.push({ t: tSeconds, bpm: Math.min(bpm, this.maxBpm) });
    // Keep at most ~2 hours of 5-second samples.
    if (this.points.length > 1500) this.points.shift();
    this.draw();
  }

  clear() {
    this.points = [];
    this.draw();
  }

  draw() {
    const { canvas, ctx } = this;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight || 160;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const padL = 26, padR = 8, padT = 8, padB = 18;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const yFor = (bpm) => padT + plotH * (1 - bpm / this.maxBpm);

    // healthy zone band (threshold .. 20 bpm)
    ctx.fillStyle = "rgba(76, 214, 164, 0.10)";
    ctx.fillRect(padL, yFor(20), plotW, yFor(this.threshold) - yFor(20));

    // threshold line
    ctx.strokeStyle = "rgba(76, 214, 164, 0.45)";
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(padL, yFor(this.threshold));
    ctx.lineTo(w - padR, yFor(this.threshold));
    ctx.stroke();
    ctx.setLineDash([]);

    // y-axis labels
    ctx.fillStyle = "#93a4c3";
    ctx.font = "10px sans-serif";
    ctx.textAlign = "right";
    for (const v of [0, this.threshold, 20]) {
      ctx.fillText(String(v), padL - 6, yFor(v) + 3);
    }

    if (this.points.length < 2) {
      ctx.textAlign = "center";
      ctx.fillText("Start a session to see your blink rate…", w / 2, h / 2);
      return;
    }

    const t0 = this.points[0].t;
    const t1 = Math.max(this.points[this.points.length - 1].t, t0 + 60);
    const xFor = (t) => padL + (plotW * (t - t0)) / (t1 - t0);

    // rate line
    ctx.strokeStyle = "#5aa9ff";
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.beginPath();
    this.points.forEach((p, i) => {
      const x = xFor(p.t), y = yFor(p.bpm);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();

    // soft fill under the line
    const last = this.points[this.points.length - 1];
    ctx.lineTo(xFor(last.t), yFor(0));
    ctx.lineTo(xFor(t0), yFor(0));
    ctx.closePath();
    ctx.fillStyle = "rgba(90, 169, 255, 0.08)";
    ctx.fill();

    // x-axis time labels
    ctx.fillStyle = "#93a4c3";
    ctx.textAlign = "center";
    const minutes = Math.floor((t1 - t0) / 60);
    const step = minutes <= 6 ? 1 : minutes <= 20 ? 5 : 15;
    for (let m = 0; m * 60 <= t1 - t0; m += step) {
      ctx.fillText(`${m}m`, xFor(t0 + m * 60), h - 4);
    }
  }
}
