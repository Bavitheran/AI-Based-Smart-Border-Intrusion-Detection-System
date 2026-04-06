// ═══════════════════════════════════════════════════════════
//  AI-Based Smart Border Intrusion Detection System v3.0
//  Mission Control — SpaceX-style UI Engine
// ═══════════════════════════════════════════════════════════

(() => {
  'use strict';

  const STATE = {
    IDLE: 'IDLE',
    IR_TRIGGERED: 'IR_TRIGGERED',
    CAMERA_ACTIVE: 'CAMERA_ACTIVE',
    AI_SCANNING: 'AI_SCANNING',
    ALERT: 'ALERT',
    SAFE: 'SAFE',
    COOLDOWN: 'COOLDOWN'
  };

  let currentState = STATE.IDLE;
  let systemOn = true;
  let buzzerEnabled = true;
  let autoMode = false;
  let audioCtx = null;
  let buzzerOsc = null;
  let buzzerGain = null;
  let totalDetections = 0;
  let totalAlerts = 0;
  let autoTimer = null;
  let startTime = Date.now();
  let cameraActive = false;
  let irSpikeActive = false;

  const $ = id => document.getElementById(id);
  const $$ = sel => document.querySelectorAll(sel);

  // ═══════════════════════════════════
  //  LOGIN
  // ═══════════════════════════════════
  const loginOverlay = $('login-overlay');
  const loginBtn = $('login-btn');
  const loginUser = $('login-user');
  const loginPass = $('login-pass');
  const loginError = $('login-error');

  loginBtn.addEventListener('click', doLogin);
  loginPass.addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });
  loginUser.addEventListener('keydown', e => { if (e.key === 'Enter') loginPass.focus(); });

  function doLogin() {
    const user = loginUser.value.trim().toUpperCase();
    const pass = loginPass.value.trim();
    if (!user || !pass) { loginError.textContent = 'ALL FIELDS REQUIRED'; return; }
    
    // Strict login condition
    if (user !== 'ADMIN' || pass !== '12345') {
       loginError.textContent = 'ACCESS DENIED: INVALID CREDENTIALS';
       loginError.style.color = 'var(--red-bright)';
       return;
    }

    loginError.textContent = 'ACCESS GRANTED: WELCOME COMMANDER';
    loginError.style.color = 'var(--green)';
    loginBtn.textContent = 'AUTHENTICATING...';
    loginBtn.disabled = true;
    setTimeout(() => {
      loginOverlay.classList.add('hidden');
      initDashboard();
    }, 1200);
  }

  // ═══════════════════════════════════
  //  DASHBOARD
  // ═══════════════════════════════════
  function initDashboard() {

    const dom = {
      clock: $('clock'),
      statusDot: $('system-status-dot'),
      statusText: $('system-status-text'),
      alertBanner: $('alert-banner'),
      offOverlay: $('system-off-overlay'),
      powerSwitch: $('power-switch'),
      // Mission bar
      msIR: $('ms-ir'),
      msCam: $('ms-cam'),
      msAI: $('ms-ai'),
      msTriggers: $('ms-triggers'),
      msAlerts: $('ms-alerts'),
      // IR
      irCanvas: $('ir-waveform-canvas'),
      irStatusDot: $('ir-status-dot'),
      irBadgeText: $('ir-badge-text'),
      irStatusValue: $('ir-status-value'),
      irCountValue: $('ir-count-value'),
      // Camera
      camCanvas: $('camera-canvas'),
      camRec: $('camera-rec'),
      camTimestamp: $('cam-timestamp'),
      camLabel: $('cam-label'),
      camFps: $('cam-fps'),
      camMode: $('cam-mode'),
      camStatusDot: $('cam-status-dot'),
      camBadgeText: $('cam-badge-text'),
      detectionBox: $('detection-box'),
      detectionBoxLabel: $('detection-box-label'),
      // AI
      scanBar: $('ai-scan-bar'),
      confHumanBar: $('conf-human-bar'),
      confHumanVal: $('conf-human-val'),
      confAnimalBar: $('conf-animal-bar'),
      confAnimalVal: $('conf-animal-val'),
      confVehicleBar: $('conf-vehicle-bar'),
      confVehicleVal: $('conf-vehicle-val'),
      aiResult: $('ai-result-value'),
      aiStatusDot: $('ai-status-dot'),
      aiBadgeText: $('ai-badge-text'),
      gaugeFill: $('gauge-fill'),
      gaugeLabelText: $('gauge-label-text'),
      // Status
      jsonOutput: $('json-output'),
      eventLog: $('event-log'),
      uptimeValue: $('uptime-value'),
      totalAlertsValue: $('total-alerts-value'),
      // Controls
      btnTrigger: $('btn-trigger'),
      btnReset: $('btn-reset'),
      btnBuzzer: $('btn-buzzer'),
      btnAuto: $('btn-auto'),
    };

    // ─── CLOCK & UPTIME ───
    function updateClock() {
      const now = new Date();
      const h = String(now.getHours()).padStart(2,'0');
      const m = String(now.getMinutes()).padStart(2,'0');
      const s = String(now.getSeconds()).padStart(2,'0');
      dom.clock.textContent = `${h}:${m}:${s}`;
      dom.camTimestamp.textContent = `${now.getFullYear()}.${String(now.getMonth()+1).padStart(2,'0')}.${String(now.getDate()).padStart(2,'0')} ${h}:${m}:${s}`;
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      const uh = String(Math.floor(elapsed/3600)).padStart(2,'0');
      const um = String(Math.floor((elapsed%3600)/60)).padStart(2,'0');
      const us = String(elapsed%60).padStart(2,'0');
      dom.uptimeValue.textContent = `${uh}:${um}:${us}`;
    }
    setInterval(updateClock, 1000);
    updateClock();

    // ─── LOGGING ───
    function log(msg, level = 'info') {
      const now = new Date();
      const t = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}:${String(now.getSeconds()).padStart(2,'0')}`;
      const entry = document.createElement('div');
      entry.className = 'log-entry';
      entry.innerHTML = `<span class="log-time">${t}</span><span class="log-msg ${level}">${msg}</span>`;
      dom.eventLog.prepend(entry);
      while (dom.eventLog.children.length > 120) dom.eventLog.removeChild(dom.eventLog.lastChild);
    }

    // ─── JSON OUTPUT ───
    function updateJSON(irStatus, camera, detection, threatLevel, action) {
      const isAlert = action === 'ALERT';
      dom.jsonOutput.innerHTML =
        `<span class="json-bracket">{</span>\n` +
        `  <span class="json-key">"ir_status"</span>: <span class="json-string">"${irStatus}"</span>,\n` +
        `  <span class="json-key">"camera"</span>: <span class="json-string">"${camera}"</span>,\n` +
        `  <span class="json-key">"detection"</span>: <span class="json-string ${isAlert ? 'alert-val' : ''}">"${detection}"</span>,\n` +
        `  <span class="json-key">"threat_level"</span>: <span class="json-string ${threatLevel === 'HIGH' ? 'alert-val' : ''}">"${threatLevel}"</span>,\n` +
        `  <span class="json-key">"action"</span>: <span class="json-string ${isAlert ? 'alert-val' : ''}">"${action}"</span>\n` +
        `<span class="json-bracket">}</span>`;
    }
    updateJSON('OFF','IDLE','NONE','LOW','MONITOR');

    // ─── IR WAVEFORM CANVAS ───
    const irCtx = dom.irCanvas.getContext('2d');
    let irWaveData = new Array(150).fill(0);

    function resizeIrCanvas() {
      const wrap = dom.irCanvas.parentElement;
      dom.irCanvas.width = wrap.offsetWidth;
      dom.irCanvas.height = wrap.offsetHeight;
    }
    resizeIrCanvas();
    window.addEventListener('resize', resizeIrCanvas);

    function drawIrWaveform(time) {
      const w = dom.irCanvas.width;
      const h = dom.irCanvas.height;
      irCtx.clearRect(0,0,w,h);

      // background
      irCtx.fillStyle = '#0a0a0a';
      irCtx.fillRect(0,0,w,h);

      // grid lines
      irCtx.strokeStyle = 'rgba(255,255,255,0.04)';
      irCtx.lineWidth = 1;
      for (let y = 10; y < h; y += 20) {
        irCtx.beginPath(); irCtx.moveTo(0,y); irCtx.lineTo(w,y); irCtx.stroke();
      }

      // data
      let val = Math.sin(time * 0.003) * 6 + (Math.random()-0.5) * 4;
      if (!systemOn) val = (Math.random()-0.5) * 1;
      else if (irSpikeActive) val += 30 + Math.random() * 15;

      irWaveData.push(val);
      if (irWaveData.length > 150) irWaveData.shift();

      const step = w / (irWaveData.length - 1);
      const mid = h / 2;

      // fill area
      irCtx.beginPath();
      irCtx.moveTo(0, mid);
      for (let i = 0; i < irWaveData.length; i++) {
        irCtx.lineTo(i * step, mid - irWaveData[i]);
      }
      irCtx.lineTo(w, mid);
      irCtx.closePath();
      irCtx.fillStyle = irSpikeActive
        ? 'rgba(230,160,0,0.08)'
        : 'rgba(255,255,255,0.04)';
      irCtx.fill();

      // line
      irCtx.beginPath();
      for (let i = 0; i < irWaveData.length; i++) {
        const x = i * step;
        const y = mid - irWaveData[i];
        if (i === 0) irCtx.moveTo(x, y); else irCtx.lineTo(x, y);
      }
      irCtx.strokeStyle = !systemOn
        ? 'rgba(58,74,90,0.5)'
        : irSpikeActive
          ? 'rgba(230,160,0,0.9)'
          : 'rgba(255,255,255,0.7)';
      irCtx.lineWidth = 1.5;
      irCtx.stroke();

      // center line
      irCtx.strokeStyle = 'rgba(255,255,255,0.06)';
      irCtx.lineWidth = 0.5;
      irCtx.beginPath(); irCtx.moveTo(0,mid); irCtx.lineTo(w,mid); irCtx.stroke();
    }

    // ─── CAMERA CANVAS ───
    const camCtx = dom.camCanvas.getContext('2d');
    let terrainPhase = 0;

    function resizeCamCanvas() {
      const rect = dom.camCanvas.parentElement.getBoundingClientRect();
      dom.camCanvas.width = rect.width;
      dom.camCanvas.height = rect.height || rect.width * (10/16);
    }
    resizeCamCanvas();
    window.addEventListener('resize', resizeCamCanvas);

    function drawCameraFeed(time) {
      const w = dom.camCanvas.width;
      const h = dom.camCanvas.height;

      if (!cameraActive || !systemOn) {
        // NO SIGNAL
        camCtx.fillStyle = '#050505';
        camCtx.fillRect(0,0,w,h);
        // static noise
        const imgData = camCtx.getImageData(0,0,w,h);
        const d = imgData.data;
        for (let i = 0; i < d.length; i+=20) {
          const v = Math.random() * (systemOn ? 18 : 8);
          d[i] = d[i+1] = d[i+2] = v; d[i+3] = 255;
        }
        camCtx.putImageData(imgData, 0, 0);

        // NO SIGNAL text
        camCtx.fillStyle = 'rgba(100,100,100,0.5)';
        camCtx.font = '500 11px Inter, sans-serif';
        camCtx.textAlign = 'center';
        camCtx.letterSpacing = '4px';
        if (systemOn) {
          camCtx.fillText('NO SIGNAL', w/2, h/2 - 10);
          camCtx.fillStyle = 'rgba(60,60,60,0.4)';
          camCtx.font = '400 8px Inter, sans-serif';
          camCtx.fillText('WAITING FOR IR TRIGGER', w/2, h/2 + 8);
        } else {
          camCtx.fillText('SYSTEM OFFLINE', w/2, h/2);
        }
        camCtx.textAlign = 'start';
        return;
      }

      // Active night-vision style — monochrome IR feed
      terrainPhase += 0.015;
      camCtx.fillStyle = '#060608';
      camCtx.fillRect(0,0,w,h);

      // Ground terrain layers
      for (let layer = 0; layer < 6; layer++) {
        const baseY = h * 0.42 + layer * (h * 0.1);
        const amp = 3 + layer * 2;
        const freq = 0.005 - layer * 0.0005;
        camCtx.beginPath();
        camCtx.moveTo(0, h);
        for (let x = 0; x <= w; x += 2) {
          const y = baseY + Math.sin(x*freq + terrainPhase + layer) * amp + Math.sin(x*freq*2 + terrainPhase*1.3) * (amp*0.3);
          camCtx.lineTo(x, y);
        }
        camCtx.lineTo(w, h);
        camCtx.closePath();
        const bright = 12 + layer * 10;
        const alpha = 0.06 + layer * 0.04;
        camCtx.fillStyle = `rgba(${bright},${bright+2},${bright},${alpha})`;
        camCtx.fill();
      }

      // horizon line
      camCtx.strokeStyle = 'rgba(255,255,255,0.04)';
      camCtx.lineWidth = 0.5;
      camCtx.beginPath();
      camCtx.moveTo(0, h*0.42); camCtx.lineTo(w, h*0.42);
      camCtx.stroke();

      // stars (monochrome)
      for (let i = 0; i < 20; i++) {
        const sx = ((101 * (i+1) * 7) % w);
        const sy = ((101 * (i+1) * 13) % (h * 0.38));
        const flicker = 0.3 + Math.sin(time*0.002 + i) * 0.7;
        camCtx.fillStyle = `rgba(255,255,255,${flicker * 0.3})`;
        camCtx.fillRect(sx, sy, 0.8, 0.8);
      }

      // film grain
      const imgData = camCtx.getImageData(0,0,w,h);
      const d = imgData.data;
      for (let i = 0; i < d.length; i+=28) {
        const n = (Math.random()-0.5) * 14;
        d[i] = Math.max(0,Math.min(255,d[i]+n));
        d[i+1] = Math.max(0,Math.min(255,d[i+1]+n));
        d[i+2] = Math.max(0,Math.min(255,d[i+2]+n));
      }
      camCtx.putImageData(imgData,0,0);

      // vignette
      const vig = camCtx.createRadialGradient(w/2,h/2,w*0.2,w/2,h/2,w*0.6);
      vig.addColorStop(0,'transparent');
      vig.addColorStop(1,'rgba(0,0,0,0.65)');
      camCtx.fillStyle = vig;
      camCtx.fillRect(0,0,w,h);

      // reticle
      camCtx.strokeStyle = 'rgba(255,255,255,0.08)';
      camCtx.lineWidth = 0.5;
      camCtx.setLineDash([4,6]);
      camCtx.beginPath();
      camCtx.moveTo(w/2,0); camCtx.lineTo(w/2,h);
      camCtx.moveTo(0,h/2); camCtx.lineTo(w,h/2);
      camCtx.stroke();
      camCtx.setLineDash([]);
      camCtx.strokeStyle = 'rgba(255,255,255,0.06)';
      camCtx.beginPath();
      camCtx.arc(w/2,h/2,28,0,Math.PI*2);
      camCtx.stroke();
    }

    // ─── AUDIO ───
    function initAudio() {
      if (audioCtx) return;
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      buzzerGain = audioCtx.createGain();
      buzzerGain.gain.value = 0;
      buzzerGain.connect(audioCtx.destination);
    }

    function startBuzzer() {
      if (!buzzerEnabled || !audioCtx || buzzerOsc) return;
      buzzerOsc = audioCtx.createOscillator();
      buzzerOsc.type = 'square';
      buzzerOsc.frequency.value = 850;
      buzzerOsc.connect(buzzerGain);
      buzzerOsc.start();
      buzzerGain.gain.setTargetAtTime(0.07, audioCtx.currentTime, 0.01);
      const lfo = audioCtx.createOscillator();
      lfo.frequency.value = 3;
      const lfoG = audioCtx.createGain();
      lfoG.gain.value = 180;
      lfo.connect(lfoG);
      lfoG.connect(buzzerOsc.frequency);
      lfo.start();
      buzzerOsc._lfo = lfo;
    }

    function stopBuzzer() {
      if (!buzzerOsc) return;
      buzzerGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.05);
      setTimeout(() => {
        try { buzzerOsc._lfo.stop(); buzzerOsc.stop(); } catch(e) {}
        buzzerOsc = null;
      }, 200);
    }

    // ─── POWER TOGGLE ───
    $('power-toggle').addEventListener('click', () => {
      systemOn = !systemOn;
      dom.powerSwitch.classList.toggle('on', systemOn);

      if (systemOn) {
        dom.offOverlay.classList.remove('visible');
        dom.statusDot.className = 'status-dot';
        dom.statusText.textContent = 'OPERATIONAL';
        dom.statusText.style.color = '';
        dom.irStatusDot.classList.remove('idle','alert');
        dom.irBadgeText.textContent = 'ONLINE';
        dom.irStatusValue.textContent = 'IDLE';
        dom.irStatusValue.className = 'ir-stat-value';
        dom.msIR.textContent = 'ONLINE';
        dom.msIR.className = 'mission-stat-value green';
        startTime = Date.now();
        log('SYSTEM: Power ON — all subsystems initializing', 'success');
        log('HARDWARE: ESP32-CAM standby — awaiting trigger', 'info');
        log('IR SENSOR: PIR HC-SR501 monitoring active', 'info');
        updateJSON('OFF','IDLE','NONE','LOW','MONITOR');
        if (autoMode) scheduleAutoDetection();
      } else {
        resetSystem();
        dom.offOverlay.classList.add('visible');
        dom.statusDot.className = 'status-dot off';
        dom.statusText.textContent = 'OFFLINE';
        dom.statusText.style.color = 'var(--gray-4)';
        dom.irStatusDot.className = 'panel-status-dot idle';
        dom.irBadgeText.textContent = 'OFFLINE';
        dom.irStatusValue.textContent = 'OFF';
        dom.irStatusValue.className = 'ir-stat-value off-val';
        dom.msIR.textContent = 'OFFLINE';
        dom.msIR.className = 'mission-stat-value';
        dom.msCam.textContent = 'OFFLINE';
        dom.msAI.textContent = 'OFFLINE';
        clearTimeout(autoTimer);
        stopBuzzer();
        log('SYSTEM: Power OFF — all subsystems shutdown', 'warn');
        updateJSON('OFF','IDLE','NONE','LOW','OFFLINE');
      }
    });

    // ─── UI SETTERS ───
    function setIRStatus(active) {
      if (!systemOn) return;
      irSpikeActive = active;
      dom.irStatusValue.textContent = active ? 'TRIGGERED' : 'IDLE';
      dom.irStatusValue.className = `ir-stat-value${active ? ' triggered' : ''}`;
      dom.irStatusDot.className = `panel-status-dot${active ? ' alert' : ''}`;
      dom.irBadgeText.textContent = active ? 'TRIGGERED' : 'ONLINE';
      dom.msIR.textContent = active ? 'TRIGGERED' : 'ONLINE';
      dom.msIR.className = `mission-stat-value${active ? ' amber' : ' green'}`;
      if (active) {
        totalDetections++;
        dom.irCountValue.textContent = totalDetections;
        dom.msTriggers.textContent = totalDetections;
      }
    }

    function setCameraStatus(active) {
      if (!systemOn) return;
      cameraActive = active;
      dom.camRec.className = `camera-rec${active ? ' active' : ''}`;
      dom.camLabel.textContent = active ? 'LIVE — MONOCHROME IR' : 'NO SIGNAL';
      dom.camMode.textContent = active ? 'IR-NV' : 'OFF';
      dom.camFps.textContent = active ? '30' : '--';
      dom.camStatusDot.className = `panel-status-dot${active ? '' : ' idle'}`;
      dom.camBadgeText.textContent = active ? 'ACTIVE' : 'NO SIGNAL';
      dom.msCam.textContent = active ? 'ACTIVE' : 'STANDBY';
      dom.msCam.className = `mission-stat-value${active ? ' green' : ''}`;
    }

    function setAIStatus(result) {
      if (!systemOn) return;
      dom.aiResult.textContent = result;
      if (result === 'HUMAN' || result === 'VEHICLE') {
        dom.aiResult.className = 'ai-result-value alert';
        dom.aiStatusDot.className = 'panel-status-dot alert';
        dom.aiBadgeText.textContent = 'THREAT';
        dom.msAI.textContent = 'ALERT';
        dom.msAI.className = 'mission-stat-value red';
      } else if (result === 'ANIMAL') {
        dom.aiResult.className = 'ai-result-value safe';
        dom.aiStatusDot.className = 'panel-status-dot';
        dom.aiBadgeText.textContent = 'ANIMAL';
        dom.msAI.textContent = 'LOW RISK';
        dom.msAI.className = 'mission-stat-value amber';
      } else if (result === 'SCANNING') {
        dom.aiResult.className = 'ai-result-value scanning';
        dom.aiStatusDot.className = 'panel-status-dot';
        dom.aiBadgeText.textContent = 'SCANNING';
        dom.msAI.textContent = 'SCANNING';
        dom.msAI.className = 'mission-stat-value';
      } else if (result === 'SAFE' || result === 'NONE') {
        dom.aiResult.className = 'ai-result-value safe';
        dom.aiStatusDot.className = 'panel-status-dot';
        dom.aiBadgeText.textContent = 'CLEAR';
        dom.msAI.textContent = 'CLEAR';
        dom.msAI.className = 'mission-stat-value green';
      } else {
        dom.aiResult.className = 'ai-result-value';
        dom.aiStatusDot.className = 'panel-status-dot idle';
        dom.aiBadgeText.textContent = 'STANDBY';
        dom.msAI.textContent = 'IDLE';
        dom.msAI.className = 'mission-stat-value';
      }
    }

    function setThreatLevel(level) {
      dom.gaugeFill.className = `gauge-fill ${level}`;
      dom.gaugeLabelText.textContent = level.toUpperCase();
      dom.gaugeLabelText.style.color = level === 'high' ? 'var(--red-bright)' : level === 'medium' ? 'var(--amber)' : 'var(--green)';
    }

    function setSystemAlert(on) {
      dom.statusDot.className = `status-dot${on ? ' alert' : ''}`;
      dom.statusText.textContent = on ? 'INTRUSION DETECTED' : 'OPERATIONAL';
      dom.statusText.style.color = on ? 'var(--red-bright)' : '';
    }

    function showDetBox(show, label = 'HUMAN DETECTED') {
      if (show) {
        const vp = dom.camCanvas.parentElement;
        const bw = 70 + Math.random()*55;
        const bh = 90 + Math.random()*50;
        const bx = vp.offsetWidth*0.3 + Math.random()*(vp.offsetWidth*0.3);
        const by = vp.offsetHeight*0.25 + Math.random()*(vp.offsetHeight*0.25);
        Object.assign(dom.detectionBox.style, { left:bx+'px', top:by+'px', width:bw+'px', height:bh+'px' });
        dom.detectionBoxLabel.textContent = label;
        dom.detectionBox.classList.add('visible');
      } else {
        dom.detectionBox.classList.remove('visible');
      }
    }

    function setAlertBanner(on) {
      dom.alertBanner.classList.toggle('active', on);
      $$('.panel').forEach(p => p.classList.toggle('alert-state', on));
    }

    function setConfidences(human, animal, vehicle) {
      dom.confHumanBar.style.width = human + '%';
      dom.confHumanVal.textContent = human ? human + '%' : '--';
      dom.confAnimalBar.style.width = animal + '%';
      dom.confAnimalVal.textContent = animal ? animal + '%' : '--';
      dom.confVehicleBar.style.width = vehicle + '%';
      dom.confVehicleVal.textContent = vehicle ? vehicle + '%' : '--';
    }

    // ─── DETECTION CYCLE (always HUMAN) ───
    async function runDetectionCycle() {
      if (currentState !== STATE.IDLE || !systemOn) return;
      initAudio();

      // Phase 1: IR Triggered
      currentState = STATE.IR_TRIGGERED;
      setIRStatus(true);
      setSystemAlert(false);
      log('IR SENSOR: Motion event detected — zone breach possible', 'warn');
      updateJSON('ON','IDLE','NONE','LOW','MONITOR');
      await sleep(1100);
      if (!systemOn) { resetSystem(); return; }

      // Phase 2: Camera on
      currentState = STATE.CAMERA_ACTIVE;
      setCameraStatus(true);
      log('ESP32-CAM: Feed activated — IR night-vision mode engaged', 'info');
      updateJSON('ON','ACTIVE','NONE','LOW','MONITOR');
      await sleep(1400);
      if (!systemOn) { resetSystem(); return; }

      // Phase 3: AI Scanning
      currentState = STATE.AI_SCANNING;
      setAIStatus('SCANNING');
      log('AI ENGINE: YOLOv8-Nano — frame analysis starting...', 'info');

      let progress = 0;
      await new Promise(res => {
        const t = setInterval(() => {
          if (!systemOn) { clearInterval(t); res(); return; }
          progress += 2.5 + Math.random()*2.5;
          if (progress >= 100) { progress = 100; clearInterval(t); res(); }
          dom.scanBar.style.width = progress + '%';
        }, 55);
      });
      if (!systemOn) { resetSystem(); return; }

      // Phase 4: ALWAYS HUMAN
      const detection = 'HUMAN';
      const conf = 82 + Math.floor(Math.random() * 14);
      setConfidences(conf, Math.floor(Math.random()*8), Math.floor(Math.random()*7));

      currentState = STATE.ALERT;
      totalAlerts++;
      dom.totalAlertsValue.textContent = totalAlerts;
      dom.msAlerts.textContent = totalAlerts;
      dom.scanBar.classList.add('alert');
      setAIStatus('HUMAN');
      setThreatLevel('high');
      setSystemAlert(true);
      showDetBox(true, `HUMAN  ${conf}%`);
      setAlertBanner(true);
      log(`AI DETECTION: HUMAN identified — confidence ${conf}%`, 'danger');
      log('SYSTEM: THREAT LEVEL HIGH — border breach confirmed', 'danger');
      log('BUZZER: Alert protocol activated', 'warn');
      updateJSON('ON','ACTIVE','HUMAN','HIGH','ALERT');
      startBuzzer();

      await sleep(5000);
      if (!systemOn) { resetSystem(); return; }

      // Cooldown
      currentState = STATE.COOLDOWN;
      stopBuzzer();
      setAlertBanner(false);
      showDetBox(false);
      dom.scanBar.classList.remove('alert');
      log('SYSTEM: Alert acknowledged — entering cooldown', 'info');
      await sleep(2000);
      if (!systemOn) { resetSystem(); return; }

      resetSystem();
    }

    function resetSystem() {
      currentState = STATE.IDLE;
      irSpikeActive = false;
      cameraActive = false;
      if (systemOn) {
        setIRStatus(false);
        setCameraStatus(false);
        setAIStatus('—');
        setThreatLevel('low');
        setSystemAlert(false);
      }
      showDetBox(false);
      setAlertBanner(false);
      setConfidences(0,0,0);
      dom.scanBar.style.width = '0%';
      dom.scanBar.classList.remove('alert');
      stopBuzzer();
      if (systemOn) {
        updateJSON('OFF','IDLE','NONE','LOW','MONITOR');
        log('SYSTEM: Passive monitoring resumed', 'info');
      }
    }

    function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

    // ─── AUTO MODE ───
    function scheduleAutoDetection() {
      if (!autoMode || !systemOn) return;
      autoTimer = setTimeout(() => {
        if (autoMode && systemOn && currentState === STATE.IDLE) runDetectionCycle();
        scheduleAutoDetection();
      }, 9000 + Math.random() * 10000);
    }

    // ─── RENDER LOOP ───
    let rafId;
    (function render(t) {
      drawIrWaveform(t);
      drawCameraFeed(t);
      rafId = requestAnimationFrame(render);
    })(0);

    // ─── CONTROLS ───
    dom.btnTrigger.addEventListener('click', () => {
      if (!systemOn) { log('SYSTEM: Cannot trigger — system is offline', 'warn'); return; }
      initAudio();
      if (currentState === STATE.IDLE) runDetectionCycle();
      else log('SYSTEM: Cycle already in progress', 'warn');
    });

    dom.btnReset.addEventListener('click', () => {
      resetSystem();
      log('MANUAL: System reset by operator', 'warn');
    });

    dom.btnBuzzer.addEventListener('click', () => {
      initAudio();
      buzzerEnabled = !buzzerEnabled;
      dom.btnBuzzer.textContent = buzzerEnabled ? '🔊 BUZZER ON' : '🔇 BUZZER OFF';
      dom.btnBuzzer.classList.toggle('active', buzzerEnabled);
      log(`BUZZER: ${buzzerEnabled ? 'Enabled' : 'Disabled'} by operator`, 'info');
      if (!buzzerEnabled) stopBuzzer();
    });

    dom.btnAuto.addEventListener('click', () => {
      autoMode = !autoMode;
      dom.btnAuto.textContent = autoMode ? '⟳ AUTO: ON' : '⟳ AUTO: OFF';
      dom.btnAuto.classList.toggle('active', autoMode);
      log(`AUTO MODE: ${autoMode ? 'Enabled' : 'Disabled'}`, 'info');
      if (autoMode && systemOn) scheduleAutoDetection();
      else clearTimeout(autoTimer);
    });

    // ─── INIT LOG ───
    log('SYSTEM: Smart Border Intrusion Detection — ONLINE', 'success');
    log('HARDWARE: ESP32-CAM connected via RTSP', 'info');
    log('HARDWARE: PIR HC-SR501 sensor active — 12m range', 'info');
    log('AI ENGINE: YOLOv8-Nano loaded — classes: human, animal, vehicle', 'info');
    log('MODE: Manual trigger — press TRIGGER IR to begin detection', 'info');
  }

})();
