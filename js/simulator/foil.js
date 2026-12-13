(() => {
  'use strict';

  const mirrorLabels = {
    energy: '能量纹镜面',
    ball: '精灵球镜面',
    quick: '先机球镜面',
    dusk: '黑暗球镜面',
    friend: '友友球镜面',
    love: '甜蜜球镜面',
    rocket: '火箭队镜面',
  };

  const mirrorNames = new Set(Object.keys(mirrorLabels));
  const mirrorMasks = new Map();
  const sparkleMasks = new Map();

  const rarityColors = {
    N: '#d2c9db', R: '#b7caed', RR: '#a9d9f7', AR: '#b8e3d7', SR: '#e7b8f0',
    MA: '#f0c3a4', SAR: '#ffd97b', MUR: '#ffb66e', mirror: '#b4e0f1',
  };

  function isMirror(finish) {
    return mirrorNames.has(finish);
  }

  function finishLabel(finish) {
    return mirrorLabels[finish] ?? ({ N: '平卡', R: 'R 闪' }[finish] ?? finish);
  }

  function mark(ctx, variant) {
    function path(points, fill = false) {
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for (const point of points.slice(1)) ctx.lineTo(...point);
      if (fill) ctx.fill();
      else ctx.stroke();
    }

    function circle(x, y, radius, fill = false) {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      if (fill) ctx.fill();
      else ctx.stroke();
    }

    function heart(x, y, scale) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      ctx.beginPath();
      ctx.moveTo(0, 12);
      ctx.bezierCurveTo(-30, -4, -12, -24, 0, -10);
      ctx.bezierCurveTo(12, -24, 30, -4, 0, 12);
      ctx.fill();
      ctx.restore();
    }

    if (variant === 'rocket') {
      ctx.font = '900 35px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('R', 0, 2);
      return;
    }

    if (['ball', 'quick', 'dusk', 'friend', 'love'].includes(variant)) {
      circle(0, 0, 20);
      path([[-20, 0], [-6, 0]]);
      path([[6, 0], [20, 0]]);
      circle(0, 0, 5);
      if (variant === 'quick') {
        path([[-15,-11],[-8,-11],[-3,-5]]);
        path([[15,-11],[8,-11],[3,-5]]);
      }
      if (variant === 'dusk') {
        path([[-14, -12], [0, -7], [14, -12]]);
        path([[-9, -16], [0, -13], [9, -16]]);
      }
      if (variant === 'friend') {
        circle(-9,-10,2,true);
        circle(0,-13,2,true);
        circle(9,-10,2,true);
      }
      if (variant === 'love') heart(0,-9,.27);
      return;
    }

    switch (variant) {
      case 'grass':
        ctx.beginPath();
        ctx.ellipse(0, -2, 9, 16, Math.PI / 4, 0, Math.PI * 2);
        ctx.fill();
        path([[-12, 13], [9, -11]]);
        break;
      case 'fire':
        ctx.beginPath();
        ctx.moveTo(0, -17);
        ctx.bezierCurveTo(17, 0, 17, 17, 0, 17);
        ctx.bezierCurveTo(-16, 17, -19, 6, -7, -6);
        ctx.quadraticCurveTo(-8, 3, -4, 4);
        ctx.quadraticCurveTo(2, -4, 0, -17);
        ctx.fill();
        break;
      case 'water':
        ctx.beginPath();
        ctx.moveTo(0,-17);
        ctx.bezierCurveTo(9,-4,20,15,0,16);
        ctx.bezierCurveTo(-20,15,-9,-4,0,-17);
        ctx.fill();
        break;
      case 'lightning':
        path([[4,-17],[-10,2],[-1,2],[-5,17],[11,-5],[2,-5],[4,-17]], true);
        break;
      case 'psychic':
        ctx.beginPath();
        ctx.ellipse(0, 0, 15, 8, 0, 0, Math.PI * 2);
        ctx.stroke();
        circle(0, 0, 5, true);
        break;
      case 'fighting':
        path([[-9,9],[-13,0],[-9,-3],[-9,-9],[-4,-11],[10,-11],[13,-6],[12,5],[6,11],[-9,9]], true);
        break;
      case 'darkness':
        ctx.beginPath();
        ctx.arc(0, 0, 13, -.98, 6.02);
        ctx.quadraticCurveTo(-9, 2, 7, -11);
        ctx.fill();
        break;
      case 'metal':
        path([[0,-14],[13,-7],[13,6],[0,14],[-13,6],[-13,-7],[0,-14]]);
        circle(0,0,4,true);
        break;
      case 'dragon':
        path([[-14,1],[-7,-9],[0,-13],[7,-7],[13,-8],[10,2],[4,4],[1,12],[-6,8],[-4,1],[-14,1]],true);
        break;
      default:
        path([[0,-15],[5,-5],[15,-4],[8,4],[9,14],[0,9],[-9,14],[-8,4],[-15,-4],[-5,-5],[0,-15]],true);
    }
  }

  function mirrorMask(card, finish) {
    const variant = finish === 'energy' ? card.type : finish;
    if (!mirrorMasks.has(variant)) {
      const canvas = document.createElement('canvas');
      canvas.width = 248;
      canvas.height = 347;
      const ctx = canvas.getContext('2d');
      ctx.strokeStyle = ctx.fillStyle = 'white';
      ctx.lineWidth = 2.1;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.rect(12, 173, 224, 151);
      ctx.clip();
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 5; col++) {
          ctx.save();
          ctx.translate(34 + col * 59 - (row % 2) * 29, 182 + row * 49);
          ctx.rotate(-.26);
          mark(ctx, variant);
          ctx.restore();
        }
      }
      mirrorMasks.set(variant, 'url("' + canvas.toDataURL() + '")');
    }
    return mirrorMasks.get(variant);
  }

  function sparkleMask(finish) {
    if (sparkleMasks.has(finish)) return sparkleMasks.get(finish);
    const canvas = document.createElement('canvas');
    canvas.width = 264;
    canvas.height = 369;
    const ctx = canvas.getContext('2d');
    const count = finish === 'MA' ? 54 : 39;
    for (let index = 0; index < count; index++) {
      const x = 5 + (index * 79 + 29) % 253;
      const y = 6 + (index * 127 + 17) % 355;
      const size = index % 9 === 0 ? 5.8 : index % 4 === 0 ? 3.3 : 1.65;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((index % 7 - 3) * .095);
      ctx.fillStyle = `rgba(255, 255, 255, ${index % 9 === 0 ? .99 : .42 + (index % 5) * .105})`;
      ctx.beginPath();
      for (let point = 0; point < 8; point++) {
        const angle = point * Math.PI / 4;
        const radius = point % 2 === 0 ? size : size * .22;
        const px = Math.cos(angle) * radius;
        const py = Math.sin(angle) * radius * 1.18;
        if (point === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    const mask = 'url("' + canvas.toDataURL() + '")';
    sparkleMasks.set(finish, mask);
    return mask;
  }

  function applyFinish(face, card, finish) {
    face.dataset.foil = isMirror(finish) ? 'mirror' : finish;
    if (isMirror(finish)) {
      const layer = document.createElement('span');
      layer.className = 'foil-glyphs';
      layer.setAttribute('aria-hidden', 'true');
      layer.style.setProperty('--glyphs', mirrorMask(card, finish));
      face.append(layer);
    }
    if (finish === 'MA' || finish === 'SAR' || finish === 'MUR') {
      const overlay = document.createElement('span');
      overlay.className = finish === 'MUR' ? 'foil-hotstamp' : 'foil-sparkles';
      overlay.setAttribute('aria-hidden', 'true');
      if (finish !== 'MUR') overlay.style.setProperty('--sparkles', sparkleMask(finish));
      face.append(overlay);
    }
  }

  function moveLight(face, x, y, intensity) {
    face.style.setProperty('--mx', Math.round(x * 100) + '%');
    face.style.setProperty('--my', Math.round(y * 100) + '%');
    face.style.setProperty('--light', intensity);
  }

  function trackLight(face) {
    face.addEventListener('pointermove', event => {
      const rect = face.getBoundingClientRect();
      moveLight(face, (event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height, .94);
    });
    for (const name of ['pointerleave', 'pointercancel']) {
      face.addEventListener(name, () => moveLight(face, .5, .5, .48));
    }
  }

  globalThis.CardexSimulator ??= {};
  Object.assign(globalThis.CardexSimulator, { applyFinish, finishLabel, isMirror, rarityColors, moveLight, trackLight });
})();
