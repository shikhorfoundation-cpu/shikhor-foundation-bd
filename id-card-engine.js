// Shikhor Foundation ID card engine: fills id-front.png and id-back.png.
(function (global) {
  const W = 638, H = 1011, SCALE = 2; // SCALE 2 = sharp 600 dpi output
  const load = (src) => new Promise((ok) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = src;
  });
  async function loadPhoto(src, endpoint) {
    const m = String(src || "").match(/drive\.google\.com\/(?:file\/d\/|.*[?&]id=)([\w-]+)/);
    for (let i = 0; m && endpoint && i < 2; i++) { // one retry
      try {
        const out = await (await fetch(`${endpoint}?action=image&id=${m[1]}`)).json();
        if (out.dataUrl) { src = out.dataUrl; break; }
      } catch (_) {}
    }
    return src ? load(src) : null;
  }
  function buildVerifyUrl(uniqueId) {
    const u = new URL("verify.html", window.location.href);
    u.search = "?id=" + encodeURIComponent(String(uniqueId || "").trim().toUpperCase());
    u.hash = "";
    return u.href;
  }
  function blank(template) {
    const c = document.createElement("canvas");
    c.width = W * SCALE; c.height = H * SCALE;
    const ctx = c.getContext("2d");
    ctx.scale(SCALE, SCALE);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(template, 0, 0, W, H);
    return c;
  }
  async function renderBothSides(member, data, endpoint) {
    const [ft, bt, photo, logo, sign] = await Promise.all([
      load("id-front.png"), load("id-back.png"), loadPhoto(member.photo, endpoint), load("logo.png"), load("signature.png")
    ]);
    if (!ft || !bt) throw new Error("id-front.png / id-back.png not found.");
    if (document.fonts) {
      // Load the fonts with the member's own text, so Bangla letters render correctly.
      const text = [member.name, member.position, member.department].join(" ") || "A";
      await Promise.all(["Inter", "Hind Siliguri"].map((n) => document.fonts.load(`700 26px '${n}'`, text))).catch(() => {});
    }

    const front = blank(ft), f = front.getContext("2d");
    if (photo) {
      const x = W * 0.286, y = H * 0.217, w = W * 0.424, h = H * 0.295;
      const s = Math.max(w / photo.width, h / photo.height);
      f.save();
      f.beginPath(); f.roundRect(x, y, w, h, 18); f.clip();
      f.drawImage(photo, (photo.width - w / s) / 2, (photo.height - h / s) / 2, w / s, h / s, x, y, w, h);
      f.restore();
    }
    const rows = [[member.name, 56], [member.uniqueId, 60.9], [member.position, 65.6],
      [member.department, 70.4], [member.bloodGroup, 75.2], [member.contact, 79.9]];
    f.fillStyle = "#3B1F0E"; f.textBaseline = "middle";
    rows.forEach(([text, y]) => {
      if (!text) return;
      let size = 26;
      do { f.font = `700 ${size--}px Inter, 'Hind Siliguri', sans-serif`; }
      while (f.measureText(text).width > W * 0.54 && size > 10);
      f.fillText(text, W * 0.325, H * y / 100);
    });

    if (sign) {
      // Cover the signature printed on id-front.png, then draw signature.png above the line.
      const x = W * 0.37, y = H * 0.823, w = W * 0.26, h = H * 0.07;
      // Stretch the background just left of the box across it, so no coloured patch shows.
      f.drawImage(front, (x - 4) * SCALE, y * SCALE, 1, h * SCALE, x, y, w, h);
      const k = Math.min(w / sign.width, h / sign.height);
      f.drawImage(sign, x + (w - sign.width * k) / 2, y + h - sign.height * k, sign.width * k, sign.height * k);
    }

    const back = blank(bt), b = back.getContext("2d");
    if (typeof QRCode === "undefined") throw new Error("QR library could not load.");
    const holder = document.createElement("div");
    new QRCode(holder, { text: buildVerifyUrl(member.uniqueId), width: 900, height: 900,
      colorDark: "#261810", colorLight: "#ffffff", correctLevel: QRCode.CorrectLevel.H });
    const x = W * 0.324, y = H * 0.282, size = W * 0.353;
    b.imageSmoothingEnabled = false;
    b.drawImage(holder.querySelector("canvas"), x, y, size, size);
    if (logo) {
      const box = size * 0.2, mid = (size - box) / 2;
      b.fillStyle = "#fff"; b.fillRect(x + mid - 3, y + mid - 3, box + 6, box + 6);
      b.imageSmoothingEnabled = true;
      b.drawImage(logo, x + mid, y + mid, box, box);
    }
    return { front: { canvas: front }, back: { canvas: back }, photoMissing: !!member.photo && !photo };
  }
  // Two pages, CR80 portrait (53.98 x 85.6 mm).
  function buildMultiPagePdfBlob(sides) {
    const pw = 153.01, ph = 242.65, objs = ["<< /Type /Catalog /Pages 2 0 R >>", ""], kids = [];
    const add = (o) => objs.push(o);
    sides.forEach(({ canvas }) => {
      const jpg = atob(canvas.toDataURL("image/jpeg", 0.98).split(",")[1]);
      const img = add(`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n${jpg}\nendstream`);
      const draw = `q ${pw} 0 0 ${ph} 0 0 cm /I Do Q`;
      const content = add(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
      kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /I ${img} 0 R >> >> /Contents ${content} 0 R >>`));
    });
    objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => k + " 0 R").join(" ")}] /Count ${kids.length} >>`;
    let pdf = "%PDF-1.4\n";
    const at = objs.map((o, i) => { const p = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
    const xref = pdf.length;
    pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + at.map((p) => String(p).padStart(10, "0") + " 00000 n \n").join("") +
      `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return new Blob([Uint8Array.from(pdf, (c) => c.charCodeAt(0))], { type: "application/pdf" });
  }
  function downloadBlob(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2500);
  }
  const canvasToBlob = (canvas, type) => new Promise((ok) => canvas.toBlob(ok, type, 0.98));
  global.ShikhorIdEngine = { buildVerifyUrl, renderBothSides, buildMultiPagePdfBlob, downloadBlob, canvasToBlob };
})(window);
