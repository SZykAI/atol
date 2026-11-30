/*
 * Atol (studio SZykAI) — wygląd żywego SZkrO: poświata wokół wyspy (WebGL), logo z czterech kółek i fala głosu.
 * Pętla działa tylko, gdy strona SZkrO jest na wierzchu albo poświata jeszcze gaśnie.
 */
(function () {
  'use strict';

  var FS = [
    'precision highp float;',
    'uniform vec2 uRes; uniform vec4 uBox; uniform float uR,uG,uL,uT,uD;',
    'float los(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }',
    'float szum(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);',
    '  return mix(mix(los(i),los(i+vec2(1,0)),f.x),mix(los(i+vec2(0,1)),los(i+vec2(1,1)),f.x),f.y); }',
    'void main(){',
    '  vec2 p=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y), q=p-uBox.xy;',
    '  vec2 k=abs(q)-uBox.zw+uR; float d=length(max(k,0.))+min(max(k.x,k.y),0.)-uR;',
    '  float a=atan(q.y/uBox.w,q.x/uBox.z); vec2 o=vec2(cos(a),sin(a));',
    '  float n1=szum(o*1.4+vec2(uT*.55,-uT*.31)), n2=szum(o*1.9-vec2(uT*.4,uT*.62)+7.), n3=szum(o*3.2+vec2(-uT*1.3,uT*.9)+3.);',
    '  vec3 c=mix(vec3(.10,.16,1.),vec3(.52,.07,1.),smoothstep(.22,.62,n1));',
    '  c=mix(c,vec3(1.,.14,.82),smoothstep(.48,.82,n2));',
    '  c=mix(c,vec3(.15,.75,1.),smoothstep(.72,.95,n3)*.7);',
    '  float e=max(d,0.)/uD, zasieg=6.+n3*n3*(8.+34.*uL)+7.*uL;',
    '  float al=clamp((exp(-e/zasieg)*(.5+.45*uL)+exp(-e/3.)*.75)*uG,0.,1.);',
    '  al*=smoothstep(0.,36.*uD,min(p.x,uRes.x-p.x))*smoothstep(0.,36.*uD,uRes.y-p.y);', // bez ostrej krawędzi okna
    '  vec4 zew=vec4(mix(c,vec3(1.),exp(-e/1.6)*.35)*al,al);',
    '  float w=min(d,0.)/uD;',
    '  float ri=clamp((exp(w/1.1)*.95+exp(w/(7.+15.*uL))*(.08+.34*uL))*uG,0.,1.);',
    '  gl_FragColor=mix(vec4(c*ri,ri),zew,smoothstep(-.8,.8,d));',
    '}'
  ].join('\n');

  // o: { ksztalt() → { x, y, w, h, r, notch, widocznosc, aktywny }, stan() → { glos, poziom, mysli, tryb } }
  function utworz(o) {
    var cv = document.getElementById('sk-blask');
    var fala = document.getElementById('sk-fala'), f2 = fala.getContext('2d');
    var strona = document.getElementById('strona-szkro');
    var krazki = strona.querySelectorAll('.sk-logo circle');
    var logo = strona.querySelector('.sk-logo svg');
    var gl = cv.getContext('webgl', { premultipliedAlpha: true });
    var U = null;

    if (gl) {
      var pr = gl.createProgram();
      [[gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position=vec4(p,0,1); }'], [gl.FRAGMENT_SHADER, FS]].forEach(function (x) {
        var s = gl.createShader(x[0]); gl.shaderSource(s, x[1]); gl.compileShader(s); gl.attachShader(pr, s);
      });
      gl.linkProgram(pr);
      if (gl.getProgramParameter(pr, gl.LINK_STATUS)) {
        gl.useProgram(pr);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        var at = gl.getAttribLocation(pr, 'p');
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
        U = {};
        ['uRes', 'uBox', 'uR', 'uG', 'uL', 'uT', 'uD'].forEach(function (n) { U[n] = gl.getUniformLocation(pr, n); });
      }
    }

    var raf = 0, t0 = 0, moc = 0, poziom = 0, kop = 0, faza = 0, obrot = -90;

    function rysujFale(mysli) {
      var W = fala.width, H = fala.height;
      f2.clearRect(0, 0, W, H);
      var g = f2.createLinearGradient(0, 0, W, 0);
      g.addColorStop(0, '#3f6bff'); g.addColorStop(.5, '#ff4fdc'); g.addColorStop(1, '#8d4bff');
      f2.strokeStyle = g; f2.lineCap = 'round'; f2.globalCompositeOperation = 'lighter';
      [[1, 3.1, 7, 1, 4.5], [.7, 4.6, -9, .6, 3], [.45, 6.4, 12, .35, 2]].forEach(function (l) {
        f2.globalAlpha = l[3]; f2.lineWidth = l[4]; f2.beginPath();
        for (var x = 0; x <= W; x += 4) {
          var u = x / W, okno = Math.pow(Math.sin(Math.PI * u), 2.2);
          var y = H / 2 + Math.sin(u * l[1] * 6.283 + faza * l[2]) * okno * l[0] * (3 + (H / 2 - 8) * poziom) * (mysli ? .35 : 1);
          if (x) f2.lineTo(x, y); else f2.moveTo(x, y);
        }
        f2.stroke();
      });
    }

    var byl = '';

    function klatka(t) {
      var k = o.ksztalt(), s = o.stan();
      // Gdy wyspa stoi i nikt nie mówi, wystarczy ok. 30 klatek/s (mniej pracy dla słabszego komputera,
      // zwłaszcza gdy model akurat liczy odpowiedź). Podczas myślenia — zawsze ok. 30, także przy obrocie logo.
      var ksztalt = k.w.toFixed(1) + ' ' + k.h.toFixed(1);
      if ((s.mysli || (!s.glos && ksztalt === byl)) && t - t0 < 28) { raf = requestAnimationFrame(klatka); return; }
      byl = ksztalt;
      var dt = Math.min(.05, Math.max(0, (t - t0) / 1000)); t0 = t;
      var celMocy = k.aktywny ? (s.tryb === 'glos' || s.mysli ? 1 : .8) : 0;
      moc += (celMocy - moc) * Math.min(1, dt * (celMocy > moc ? 6 : 9));
      kop *= Math.exp(-dt * 4.5);
      var cel = s.glos ? s.poziom : s.mysli ? .22 + .14 * Math.sin(t / 160) : .06 + .05 * Math.sin(t / 700);
      var chce = Math.max(cel, kop * .75);
      poziom += (chce - poziom) * Math.min(1, dt * (chce > poziom ? 18 : 6));
      faza += dt * (.45 + 1.5 * (s.mysli ? 1 : 0) + .7 * poziom);

      var widac = moc * k.widocznosc;
      if (U) {
        var dpr = Math.min(window.devicePixelRatio || 1, s.mysli ? 1 : 1.5);
        var W = Math.round(window.innerWidth * dpr), H = Math.round(window.innerHeight * dpr);
        if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; gl.viewport(0, 0, W, H); }
        var gora = k.notch ? -60 : k.y, dol = k.y + k.h;       // notch: bez górnej krawędzi
        gl.uniform2f(U.uRes, W, H);
        gl.uniform4f(U.uBox, k.x * dpr, (gora + dol) / 2 * dpr, k.w / 2 * dpr, Math.max(1, (dol - gora) / 2) * dpr);
        gl.uniform1f(U.uR, k.r * dpr); gl.uniform1f(U.uG, widac); gl.uniform1f(U.uL, poziom);
        gl.uniform1f(U.uT, faza); gl.uniform1f(U.uD, dpr);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }

      if (k.aktywny) {
        obrot += dt * (14 + (s.mysli ? 330 : 0) + 40 * poziom);
        var rozsun = 16 + 5 * poziom - (s.mysli ? 7 * (.5 + .5 * Math.sin(t / 190)) : 0);
        for (var i = 0; i < krazki.length; i++) {
          var a = (obrot + i * 90) * Math.PI / 180;
          krazki[i].setAttribute('cx', (Math.cos(a) * rozsun).toFixed(2));
          krazki[i].setAttribute('cy', (Math.sin(a) * rozsun).toFixed(2));
        }
        logo.style.transform = 'scale(' + (1 + .1 * poziom).toFixed(3) + ')';
        if (s.tryb === 'glos') rysujFale(s.mysli);
      }

      if (k.aktywny || moc > .01) raf = requestAnimationFrame(klatka);
      else { raf = 0; moc = 0; if (U) gl.clear(gl.COLOR_BUFFER_BIT); }
    }

    return {
      budz: function () { if (!raf) { t0 = performance.now(); raf = requestAnimationFrame(klatka); } },
      // krótki błysk: klawisz, wysłanie, kolejny kawałek odpowiedzi
      kop: function (ile) { kop = Math.min(1, kop + ile); }
    };
  }

  window.AtolBlask = { utworz: utworz };
})();
