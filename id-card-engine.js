// Shikhor Foundation ID card engine: fills id-front.png and id-back.png.
(function (global) {
  const W = 638, H = 1011, SCALE = 2; // ~600 DPI at CR80 (53.98 x 85.6 mm)

  const load = (src) => new Promise((ok) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = src;
  });

  async function loadPhoto(src, endpoint) {
    const m = String(src || "").match(/drive\.google\.com\/(?:file\/d\/|.*[?&]id=)([\w-]+)/);
    for (let i = 0; m && endpoint && i < 2; i++) {
      try {
        const res = await fetch(`${endpoint}?action=image&id=${encodeURIComponent(m[1])}`);
        if (!res.ok) continue;
        const out = await res.json();
        if (out && out.dataUrl) { src = out.dataUrl; break; }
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
    c.width = W * SCALE;
    c.height = H * SCALE;
    const ctx = c.getContext("2d");
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(template, 0, 0, W, H);
    return c;
  }

  function fitFontSize(ctx, text, maxWidth, startSize = 24, minSize = 11) {
    let size = startSize;
    while (size > minSize) {
      ctx.font = `700 ${size}px Inter, 'Hind Siliguri', sans-serif`;
      if (ctx.measureText(text).width <= maxWidth) return size;
      size--;
    }
    return minSize;
  }

  async function renderBothSides(member, _data, endpoint) {
    const [ft, bt, photo, logo, sign] = await Promise.all([
      load("id-front.png"),
      load("id-back.png"),
      loadPhoto(member && member.photo, endpoint),
      load("logo.png"),
      load("signature.png")
    ]);
    if (!ft || !bt) throw new Error("id-front.png / id-back.png not found.");

    if (document.fonts) {
      const text = [member.name, member.position, member.department].filter(Boolean).join(" ") || "A";
      await Promise.all(
        ["Inter", "Hind Siliguri"].map((n) => document.fonts.load(`700 24px '${n}'`, text))
      ).catch(() => {});
    }

    // ---------------- FRONT ----------------
    const front = blank(ft);
    const f = front.getContext("2d");

    // Photo inside the rounded brown frame
    if (photo && photo.width && photo.height) {
      const px = W * 0.289;
      const py = H * 0.228;
      const pw = W * 0.422;
      const ph = H * 0.290;
      const s = Math.max(pw / photo.width, ph / photo.height);
      const sw = pw / s, sh = ph / s;
      const sx = (photo.width - sw) / 2, sy = (photo.height - sh) / 2;

      f.save();
      f.beginPath();
      f.roundRect(px, py, pw, ph, 26);
      f.clip();
      f.drawImage(photo, sx, sy, sw, sh, px, py, pw, ph);
      f.restore();
    }

    // Fields inside the 6 rounded input boxes (left: ~36.8%, width: ~51.5%)
    const textX = W * 0.372;
    const maxTextW = W * 0.505;
    const rows = [
      [member.name, 57.35],
      [member.uniqueId, 62.10],
      [member.position, 66.85],
      [member.department, 71.60],
      [member.bloodGroup, 76.35],
      [member.contact, 81.10]
    ];

    f.fillStyle = "#3B1F0E";
    f.textAlign = "left";
    f.textBaseline = "middle";
    for (const [val, yPct] of rows) {
      if (!val) continue;
      const str = String(val).trim();
      const size = fitFontSize(f, str, maxTextW, 23, 11);
      f.font = `700 ${size}px Inter, 'Hind Siliguri', sans-serif`;
      f.fillText(str, textX, (H * yPct) / 100);
    }

    // Signature right above the line (keeping the line & "Authorized Signature" intact)
    if (sign && sign.width && sign.height) {
      const sx = W * 0.36;
      const sy = H * 0.848;
      const sw = W * 0.28;
      const sh = H * 0.046;

      // Soft cream cover over the baked-in scribble without erasing the horizontal line
      f.save();
      f.fillStyle = "#FCF6EA";
      f.fillRect(sx, sy, sw, sh - 3);
      const k = Math.min(sw / sign.width, (sh - 4) / sign.height);
      const dw = sign.width * k;
      const dh = sign.height * k;
      f.drawImage(sign, sx + (sw - dw) / 2, sy + (sh - 4) - dh, dw, dh);
      f.restore();
    }

    // ---------------- BACK ----------------
    const back = blank(bt);
    const b = back.getContext("2d");
    if (typeof QRCode === "undefined") throw new Error("QR library could not load.");

    const holder = document.createElement("div");
    new QRCode(holder, {
      text: buildVerifyUrl(member.uniqueId),
      width: 900,
      height: 900,
      colorDark: "#261810",
      colorLight: "#FCF6EA",
      correctLevel: QRCode.CorrectLevel.H
    });
    const qrCanvas = holder.querySelector("canvas");
    if (!qrCanvas) throw new Error("QR canvas could not be generated.");

    // Centered inside the corner-bracket QR box
    const qrSize = W * 0.33;
    const qx = (W - qrSize) / 2;
    const qy = H * 0.295;

    b.save();
    b.imageSmoothingEnabled = false;
    b.drawImage(qrCanvas, qx, qy, qrSize, qrSize);

    if (logo && logo.width && logo.height) {
      const box = qrSize * 0.21;
      const mid = (qrSize - box) / 2;
      b.fillStyle = "#FCF6EA";
      b.fillRect(qx + mid - 4, qy + mid - 4, box + 8, box + 8);
      b.imageSmoothingEnabled = true;
      b.imageSmoothingQuality = "high";
      b.drawImage(logo, qx + mid, qy + mid, box, box);
    }
    b.restore();

    return {
      front: { canvas: front },
      back: { canvas: back },
      photoMissing: !!(member && member.photo) && !photo
    };
  }

  function buildMultiPagePdfBlob(sides) {
    const pw = 153.01, ph = 242.65;
    const enc = new TextEncoder();
    const parts = [];
    let offset = 0;
    const offsets = [];

    const pushBytes = (bytes) => {
      parts.push(bytes);
      offset += bytes.length;
    };
    const pushStr = (s) => pushBytes(enc.encode(s));

    const pages = sides.map(({ canvas }) => {
      const b64 = canvas.toDataURL("image/jpeg", 0.98).split(",")[1];
      const bin = atob(b64);
      const jpg = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) jpg[i] = bin.charCodeAt(i);
      return { width: canvas.width, height: canvas.height, jpg };
    });

    const objects = [];
    const addObj = (fn) => {
      const id = objects.length + 1;
      objects.push(fn(id));
      return id;
    };

    const catalogId = addObj(() => [enc.encode("<< /Type /Catalog /Pages 2 0 R >>")]);
    const pagesId = addObj(() => null);
    const kidIds = [];

    for (const p of pages) {
      const imgId = addObj(() => [
        enc.encode(
          `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>\nstream\n`
        ),
        p.jpg,
        enc.encode("\nendstream")
      ]);
      const drawBytes = enc.encode(`q ${pw} 0 0 ${ph} 0 0 cm /I Do Q`);
      const contentId = addObj(() => [
        enc.encode(`<< /Length ${drawBytes.length} >>\nstream\n`),
        drawBytes,
        enc.encode("\nendstream")
      ]);
      const pageId = addObj(() => [
        enc.encode(
          `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pw} ${ph}] ` +
          `/Resources << /XObject << /I ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`
        )
      ]);
      kidIds.push(pageId);
    }

    objects[pagesId - 1] = () => [
      enc.encode(`<< /Type /Pages /Kids [${kidIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${kidIds.length} >>`)
    ];

    pushStr("%PDF-1.4\n");
    for (let i = 0; i < objects.length; i++) {
      offsets.push(offset);
      pushStr(`${i + 1} 0 obj\n`);
      for (const chunk of objects[i](i + 1)) pushBytes(chunk);
      pushStr("\nendobj\n");
    }

    const xrefStart = offset;
    pushStr(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
    for (const off of offsets) {
      pushStr(`${String(off).padStart(10, "0")} 00000 n \n`);
    }
    pushStr(
      `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF`
    );

    return new Blob(parts, { type: "application/pdf" });
  }

  function downloadBlob(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2500);
  }

  const canvasToBlob = (canvas, type) => new Promise((ok) => canvas.toBlob(ok, type, 0.98));

  global.ShikhorIdEngine = {
    buildVerifyUrl,
    renderBothSides,
    buildMultiPagePdfBlob,
    downloadBlob,
    canvasToBlob
  };
})(window);
