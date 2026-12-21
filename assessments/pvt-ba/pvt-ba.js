import {
  Game,
  Action,
  Scene,
  Shape,
  Label,
  LabelHorizontalAlignmentMode,
  Sprite,
  Timer,
  WebColors,
  RandomDraws,
  Transition,
  Easings,
} from "@m2c2kit/core";
import { AdaptiveAlgorithm, Classification } from "./adaptive-algorithm.js?v=7";

// m2c2kit standard palette (light background)
const SCENE_BG = [255, 255, 255, 1];
const TEXT_PRIMARY = [0, 0, 0, 1];
const TEXT_SECONDARY = [100, 100, 100, 1];
const TEXT_TERTIARY = [140, 140, 140, 1];
const BUTTON_BG = [0, 0, 0, 1];
const BUTTON_TEXT = [255, 255, 255, 1];
const START_BUTTON_BG = [0, 128, 0, 1];

// Stimulus / feedback colors
const STIMULUS_BOX_BG = [230, 230, 240, 1];
const STIMULUS_BOX_BORDER = [180, 180, 200, 1];
const GREEN = [76, 175, 80, 1];
const YELLOW = [200, 160, 0, 1];
const RED = [244, 67, 54, 1];

const GAME_WIDTH = 400;

export class PvtBa extends Game {
  constructor() {
    const gameHeight = 800;

    const defaultParameters = {
      max_duration_seconds: {
        default: 180,
        type: "number",
        description: "Maximum test duration in seconds",
      },
      min_duration_seconds: {
        default: 0,
        type: "number",
        description:
          "Minimum test duration in seconds, before which the test cannot stop early. Set it to max_duration_seconds for a fixed-length test.",
      },
      min_isi_ms: {
        default: 1000,
        type: "number",
        description: "Minimum inter-stimulus interval in ms",
      },
      max_isi_ms: {
        default: 4000,
        type: "number",
        description: "Maximum inter-stimulus interval in ms",
      },
      lapse_threshold_ms: {
        default: 355,
        type: "number",
        description: "Reaction time threshold for a lapse in ms",
      },
      false_start_threshold_ms: {
        default: 100,
        type: "number",
        description: "Reaction time threshold for a false start in ms",
      },
      decision_threshold: {
        default: 0.99619,
        type: "number",
        description: "Posterior probability threshold to stop the test",
      },
      feedback_duration_ms: {
        default: 1000,
        type: "number",
        description: "Duration of feedback display in ms",
      },
      show_quit_button: {
        default: false,
        type: "boolean",
        description: "Whether to show a quit button",
      },
      show_tutorial: {
        default: true,
        type: "boolean",
        description:
          "Whether to show the multi-screen tutorial before the test",
      },
      show_results: {
        default: false,
        type: "boolean",
        description:
          "Whether to show the detailed results page with High/Medium/Low classification. When false, participants see a simple completion message.",
      },
      show_trial_status: {
        default: false,
        type: "boolean",
        description:
          "Whether to show a line at the bottom of the trial screen with the trial number and the count of lapses and false starts (LpFS); off by default",
      },
    };

    super({
      name: "PVT-BA",
      id: "pvt-ba",
      publishUuid: "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
      // 1.0.1: likelihood ratios corrected to Figure 1 of Basner 2022
      version: "1.0.1",
      shortDescription:
        "Adaptive Psychomotor Vigilance Test measuring sustained attention and reaction time",
      width: GAME_WIDTH,
      height: gameHeight,
      stretch: true,
      fonts: [
        {
          fontName: "roboto",
          url: "fonts/roboto/Roboto-Regular.ttf",
        },
      ],
      images: [
        {
          imageName: "rightThumb",
          width: 165,
          height: 198,
          url: "images/rightthumb.svg",
        },
        {
          imageName: "mouseCursor",
          width: 80,
          height: 120,
          url: "images/mousecursor.svg",
        },
      ],
      trialSchema: {
        trial_index: { type: "integer", description: "0-based trial index" },
        rt_ms: {
          type: ["number", "null"],
          description: "Reaction time in milliseconds, null if no response",
        },
        isi_ms: {
          type: "number",
          description: "Inter-stimulus interval for this trial in ms",
        },
        stimulus_onset_timestamp: {
          type: "number",
          description: "performance.now() when stimulus appeared",
        },
        response_timestamp: {
          type: ["number", "null"],
          description: "performance.now() when response occurred",
        },
        is_lapse: {
          type: "boolean",
          description: "Whether RT >= lapse threshold",
        },
        is_false_start: {
          type: "boolean",
          description: "Whether RT < false start threshold or no stimulus",
        },
        cumulative_lpfs: {
          type: "integer",
          description: "Running total of lapses + false starts",
        },
        elapsed_test_time_ms: {
          type: "number",
          description: "Time since first trial started in ms",
        },
        time_bin: {
          type: "integer",
          description: "30-second time bin (0-5)",
        },
        posterior_high: {
          type: "number",
          description: "Posterior probability of HIGH performance",
        },
        posterior_medium: {
          type: "number",
          description: "Posterior probability of MEDIUM performance",
        },
        posterior_low: {
          type: "number",
          description: "Posterior probability of LOW performance",
        },
        classification: {
          type: ["string", "null"],
          description:
            "Final classification (HIGH/MEDIUM/LOW), only on last trial",
        },
      },
      parameters: defaultParameters,
    });

    this._H = gameHeight;
  }

  // Scale a Y coordinate from the 800px reference design to the actual height.
  _py(y800) {
    return Math.round((this._H * y800) / 800);
  }

  async initialize() {
    await super.initialize();

    // State
    this._algorithm = new AdaptiveAlgorithm(
      this.getParameter("decision_threshold"),
    );
    this._testStartTime = 0;
    this._stimulusOnsetTime = 0;
    this._stimulusActive = false;
    this._waitingForISI = false;
    this._responded = false;
    this._counterInterval = null;
    this._demoCounterInterval = null;
    this._demoThumb = null;
    this._demoThumbRest = null;
    this._demoBox = null;
    this._demoRipple = null;
    this._demoRippleHome = null;
    this._pointerIsCursor = false;
    this._currentISI = 0;
    this._testEnded = false;

    if (this.getParameter("show_tutorial")) {
      this._buildTutorialScenes();
    } else {
      this._buildInstructionsScene();
    }
    this._buildCountdownScene();
    this._buildTrialScene();
    if (this.getParameter("show_results")) {
      this._buildResultsScene();
    } else {
      this._buildEndScene();
    }
  }

  _addSkipTutorialButton(scene, zPos = 20) {
    const skipLabel = new Label({
      text: "Skip tutorial",
      fontSize: 14,
      fontColor: TEXT_TERTIARY,
      position: { x: 200, y: this._py(760) },
      isUserInteractionEnabled: true,
      zPosition: zPos,
    });
    scene.addChild(skipLabel);

    skipLabel.onTapDown(() => {
      this._stopDemoCounter();
      this.presentScene("countdown", Transition.none());
    });
  }

  _stopDemoCounter() {
    if (this._demoCounterInterval) {
      clearInterval(this._demoCounterInterval);
      this._demoCounterInterval = null;
    }
    if (this._demoThumb) {
      this._demoThumb.removeAllActions();
      if (this._demoThumbRest) {
        this._demoThumb.position = this._demoThumbRest;
      }
      this._demoThumb.scale = 1;
    }
    if (this._demoRipple) {
      this._demoRipple.removeAllActions();
      this._demoRipple.hidden = true;
      this._demoRipple.alpha = 0;
    }
    if (this._demoBox) {
      this._demoBox.strokeColor = STIMULUS_BOX_BORDER;
    }
  }

  _setDemoThumbPressed(pressed) {
    const thumb = this._demoThumb;
    const rest = this._demoThumbRest;
    if (!thumb || !rest) return;

    thumb.removeAllActions();

    // Desktop: the pointer is a mouse cursor. A "press" is a momentary click
    // (quick press-and-release pulse + an expanding ring), not a sustained lift.
    if (this._pointerIsCursor) {
      if (pressed) {
        thumb.run(
          Action.sequence([
            Action.group([
              Action.move({
                point: { x: rest.x - 4, y: rest.y - 6 },
                duration: 70,
                easing: Easings.cubicOut,
              }),
              Action.scale({ scale: 0.82, duration: 70 }),
            ]),
            Action.group([
              Action.move({ point: rest, duration: 130, easing: Easings.cubicInOut }),
              Action.scale({ scale: 1, duration: 130 }),
            ]),
          ]),
        );
        this._playClickRipple();
      } else {
        thumb.position = rest;
        thumb.scale = 1;
      }
      return;
    }

    // Touch: the thumb lifts toward the box on tap and settles back afterwards.
    const dest = pressed
      ? { x: rest.x - 10, y: rest.y - 32 }
      : rest;
    const duration = pressed ? 80 : 160;
    thumb.run(
      Action.group([
        Action.move({
          point: dest,
          duration,
          easing: pressed ? Easings.cubicOut : Easings.cubicInOut,
        }),
        Action.scale({
          scale: pressed ? 0.88 : 1,
          duration,
        }),
      ]),
    );
  }

  // Expanding "click" ring shown at the cursor tip on each demo click (desktop).
  _playClickRipple() {
    const ripple = this._demoRipple;
    const home = this._demoRippleHome;
    if (!ripple || !home) return;
    ripple.removeAllActions();
    ripple.position = home;
    ripple.scale = 0.25;
    ripple.alpha = 0.55;
    ripple.hidden = false;
    ripple.run(
      Action.sequence([
        Action.group([
          Action.scale({ scale: 1.6, duration: 400 }),
          Action.fadeAlpha({ alpha: 0, duration: 400 }),
        ]),
        Action.custom({
          callback: () => {
            ripple.hidden = true;
          },
        }),
      ]),
    );
  }

  _startDemoCounter(demoCounter, demoBox) {
    this._demoBox = demoBox;
    this._stopDemoCounter();

    // Typical PVT responses: a mix of quicker and slower average times.
    const demoRtsMs = [231, 278, 241, 319];
    const emptyMsByTrial = [1000, 1400, 850, 1200];
    const holdMs = 800;
    const lapseThreshold = this.getParameter("lapse_threshold_ms");
    let trialIndex = 0;
    let phase = "empty";
    let phaseStart = Timer.now();
    demoCounter.text = "";
    demoCounter.fontColor = GREEN;
    demoBox.strokeColor = STIMULUS_BOX_BORDER;
    this._setDemoThumbPressed(false);

    const feedbackColor = (rt) =>
      rt < lapseThreshold * 0.7 ? GREEN : YELLOW;

    this._demoCounterInterval = setInterval(() => {
      const now = Timer.now();
      const elapsed = now - phaseStart;
      const targetRt = demoRtsMs[trialIndex];
      const emptyMs = emptyMsByTrial[trialIndex];

      if (phase === "empty") {
        demoCounter.text = "";
        if (elapsed >= emptyMs) {
          phase = "counting";
          phaseStart = now;
          demoCounter.fontColor = GREEN;
          demoBox.strokeColor = STIMULUS_BOX_BORDER;
          demoCounter.text = "1";
        }
      } else if (phase === "counting") {
        const ms = Math.max(1, Math.round(now - phaseStart));
        if (ms >= targetRt) {
          demoCounter.text = String(targetRt);
          const color = feedbackColor(targetRt);
          demoCounter.fontColor = color;
          demoBox.strokeColor = color;
          phase = "hold";
          phaseStart = now;
          this._setDemoThumbPressed(true);
        } else {
          demoCounter.text = String(ms);
        }
      } else if (elapsed >= holdMs) {
        trialIndex = (trialIndex + 1) % demoRtsMs.length;
        phase = "empty";
        phaseStart = now;
        demoCounter.text = "";
        demoCounter.fontColor = GREEN;
        demoBox.strokeColor = STIMULUS_BOX_BORDER;
        this._setDemoThumbPressed(false);
      }
    }, 16);
  }

  _buildTutorialScenes() {
    // --- Screen 1: Welcome ---
    const scene1 = new Scene({
      name: "tutorial_1",
      backgroundColor: SCENE_BG,
    });
    this.addScene(scene1);
    this._addSkipTutorialButton(scene1);

    const welcome = new Label({
      text: "Psychomotor\nVigilance Test",
      fontSize: 32,
      fontColor: TEXT_PRIMARY,
      position: { x: 200, y: this._py(200) },
      preferredMaxLayoutWidth: 340,
    });
    scene1.addChild(welcome);

    const desc = new Label({
      text: "This is a brief test of your\nreaction time and attention.",
      fontSize: 20,
      fontColor: TEXT_SECONDARY,
      position: { x: 200, y: this._py(340) },
      preferredMaxLayoutWidth: 340,
    });
    scene1.addChild(desc);

    const desc2 = new Label({
      text: "It will take about 3 minutes\nor less.",
      fontSize: 18,
      fontColor: TEXT_TERTIARY,
      position: { x: 200, y: this._py(430) },
      preferredMaxLayoutWidth: 340,
    });
    scene1.addChild(desc2);

    const nextBtn1 = new Shape({
      rect: { width: 200, height: 56 },
      cornerRadius: 28,
      fillColor: BUTTON_BG,
      position: { x: 200, y: this._py(670) },
      isUserInteractionEnabled: true,
      zPosition: 10,
    });
    scene1.addChild(nextBtn1);

    const nextLabel1 = new Label({
      text: "NEXT",
      fontSize: 22,
      fontColor: BUTTON_TEXT,
      position: { x: 200, y: this._py(670) },
      zPosition: 11,
    });
    scene1.addChild(nextLabel1);

    nextBtn1.onTapDown(() => {
      this.presentScene("tutorial_2", Transition.none());
    });

    // --- Screen 2: Thumb/mouse positioning ---
    const isTouchDevice =
      ("ontouchstart" in window) || (navigator.maxTouchPoints > 0);
    // Touch devices see a thumb illustration; desktop sees a mouse cursor.
    const pointerImage = isTouchDevice ? "rightThumb" : "mouseCursor";

    const scene2 = new Scene({
      name: "tutorial_2",
      backgroundColor: SCENE_BG,
    });
    this.addScene(scene2);
    this._addSkipTutorialButton(scene2);

    const thumbTitle = new Label({
      text: "How It Works",
      fontSize: 28,
      fontColor: TEXT_PRIMARY,
      position: { x: 200, y: this._py(120) },
    });
    scene2.addChild(thumbTitle);

    const thumbBox = new Shape({
      rect: { width: 220, height: 90 },
      cornerRadius: 12,
      fillColor: STIMULUS_BOX_BG,
      strokeColor: STIMULUS_BOX_BORDER,
      lineWidth: 2,
      position: { x: 200, y: this._py(300) },
    });
    scene2.addChild(thumbBox);

    const thumbInstr = new Label({
      text: "The task will begin with an\nempty box on the screen.",
      fontSize: 20,
      fontColor: TEXT_SECONDARY,
      position: { x: 200, y: this._py(460) },
      preferredMaxLayoutWidth: 340,
    });
    scene2.addChild(thumbInstr);

    const thumbHint = new Label({
      text: isTouchDevice
        ? "When it starts, hover your thumb\nover the screen so you can tap quickly."
        : "When it starts, position your mouse\nover the box so you can click quickly.",
      fontSize: 16,
      fontColor: TEXT_TERTIARY,
      position: { x: 200, y: this._py(570) },
      preferredMaxLayoutWidth: 340,
    });
    scene2.addChild(thumbHint);

    const posIllustration = new Sprite({
      imageName: pointerImage,
      position: isTouchDevice
        ? { x: 310, y: this._py(440) }
        : { x: 300, y: this._py(400) },
      zPosition: 5,
    });
    scene2.addChild(posIllustration);

    const nextBtn2 = new Shape({
      rect: { width: 200, height: 56 },
      cornerRadius: 28,
      fillColor: BUTTON_BG,
      position: { x: 200, y: this._py(670) },
      isUserInteractionEnabled: true,
      zPosition: 10,
    });
    scene2.addChild(nextBtn2);

    const nextLabel2 = new Label({
      text: "NEXT",
      fontSize: 22,
      fontColor: BUTTON_TEXT,
      position: { x: 200, y: this._py(670) },
      zPosition: 11,
    });
    scene2.addChild(nextLabel2);

    nextBtn2.onTapDown(() => {
      this.presentScene("tutorial_3", Transition.none());
    });

    // --- Screen 3: How it works ---
    const scene3 = new Scene({
      name: "tutorial_3",
      backgroundColor: SCENE_BG,
    });
    this.addScene(scene3);
    this._addSkipTutorialButton(scene3);

    const howTitle = new Label({
      text: "How It Works",
      fontSize: 28,
      fontColor: TEXT_PRIMARY,
      position: { x: 200, y: this._py(100) },
    });
    scene3.addChild(howTitle);

    const demoBox = new Shape({
      rect: { width: 220, height: 90 },
      cornerRadius: 12,
      fillColor: STIMULUS_BOX_BG,
      strokeColor: STIMULUS_BOX_BORDER,
      lineWidth: 2,
      position: { x: 200, y: this._py(240) },
    });
    scene3.addChild(demoBox);

    const demoCounter = new Label({
      text: "",
      fontSize: 48,
      fontColor: GREEN,
      position: { x: 200, y: this._py(240) },
      zPosition: 12,
    });
    scene3.addChild(demoCounter);

    const pointerRest = isTouchDevice
      ? { x: 310, y: this._py(390) }
      : { x: 300, y: this._py(380) };
    const demoPointer = new Sprite({
      imageName: pointerImage,
      position: { x: pointerRest.x, y: pointerRest.y },
      zPosition: 8,
    });
    scene3.addChild(demoPointer);

    // Desktop only: an expanding ring at the cursor tip on each demo click.
    // The cursor's hotspot (viewBox 0,0) sits up-left of the sprite centre.
    let demoRipple = null;
    let rippleHome = null;
    if (!isTouchDevice) {
      rippleHome = { x: pointerRest.x - 33, y: pointerRest.y - 53 };
      demoRipple = new Shape({
        circleOfRadius: 26,
        fillColor: [0, 0, 0, 0],
        strokeColor: [0, 0, 0, 0.5],
        lineWidth: 4,
        position: { x: rippleHome.x, y: rippleHome.y },
        zPosition: 7,
        hidden: true,
      });
      scene3.addChild(demoRipple);
    }

    scene3.onAppear(() => {
      this._pointerIsCursor = !isTouchDevice;
      this._demoThumb = demoPointer;
      this._demoThumbRest = { x: pointerRest.x, y: pointerRest.y };
      this._demoRipple = demoRipple;
      this._demoRippleHome = rippleHome;
      this._startDemoCounter(demoCounter, demoBox);
    });

    const howInstr1 = new Label({
      text: "A counter will appear in the box.",
      fontSize: 18,
      fontColor: TEXT_SECONDARY,
      position: { x: 30, y: this._py(360) },
      anchorPoint: { x: 0, y: 0.5 },
      preferredMaxLayoutWidth: 340,
      zPosition: 7,
    });
    scene3.addChild(howInstr1);

    const howInstr2 = new Label({
      text: isTouchDevice
        ? "Tap the screen as quickly as\npossible when the counter appears."
        : "Click as quickly as possible\nwhen the counter appears.",
      fontSize: 18,
      fontColor: TEXT_SECONDARY,
      position: { x: 30, y: this._py(430) },
      anchorPoint: { x: 0, y: 0.5 },
      preferredMaxLayoutWidth: 340,
      horizontalAlignmentMode: LabelHorizontalAlignmentMode.Left,
      zPosition: 7,
    });
    scene3.addChild(howInstr2);

    const howInstr3 = new Label({
      text: isTouchDevice
        ? "Do NOT tap when the box is empty."
        : "Do NOT click when the box is empty.",
      fontSize: 18,
      fontColor: RED,
      position: { x: 200, y: this._py(510) },
      preferredMaxLayoutWidth: 340,
    });
    scene3.addChild(howInstr3);

    const beginBtn = new Shape({
      rect: { width: 200, height: 56 },
      cornerRadius: 28,
      fillColor: START_BUTTON_BG,
      position: { x: 200, y: this._py(670) },
      isUserInteractionEnabled: true,
      zPosition: 10,
    });
    scene3.addChild(beginBtn);

    const beginLabel = new Label({
      text: "BEGIN",
      fontSize: 22,
      fontColor: BUTTON_TEXT,
      position: { x: 200, y: this._py(670) },
      zPosition: 11,
    });
    scene3.addChild(beginLabel);

    beginBtn.onTapDown(() => {
      this._stopDemoCounter();
      this.presentScene("countdown", Transition.none());
    });
  }

  _buildInstructionsScene() {
    const scene = new Scene({ name: "instructions", backgroundColor: SCENE_BG });
    this.addScene(scene);

    const title = new Label({
      text: "Psychomotor Vigilance Test",
      fontSize: 28,
      fontColor: TEXT_PRIMARY,
      position: { x: 200, y: this._py(140) },
    });
    scene.addChild(title);

    const box = new Shape({
      rect: { width: 220, height: 90 },
      cornerRadius: 12,
      fillColor: STIMULUS_BOX_BG,
      strokeColor: STIMULUS_BOX_BORDER,
      lineWidth: 2,
      position: { x: 200, y: this._py(300) },
    });
    scene.addChild(box);

    const exampleCounter = new Label({
      text: "325",
      fontSize: 48,
      fontColor: GREEN,
      position: { x: 200, y: this._py(300) },
    });
    scene.addChild(exampleCounter);

    const instr1 = new Label({
      text: "A counter will appear in the box above.",
      fontSize: 18,
      fontColor: TEXT_SECONDARY,
      position: { x: 200, y: this._py(420) },
      preferredMaxLayoutWidth: 340,
    });
    scene.addChild(instr1);

    const instr2 = new Label({
      text: "Tap the screen as quickly as possible\nwhen the counter appears.",
      fontSize: 18,
      fontColor: TEXT_SECONDARY,
      position: { x: 200, y: this._py(490) },
      preferredMaxLayoutWidth: 340,
    });
    scene.addChild(instr2);

    const instr3 = new Label({
      text: "Do NOT tap when the box is empty.",
      fontSize: 18,
      fontColor: RED,
      position: { x: 200, y: this._py(560) },
      preferredMaxLayoutWidth: 340,
    });
    scene.addChild(instr3);

    const tapHint = new Label({
      text: "Tap anywhere to begin",
      fontSize: 14,
      fontColor: TEXT_TERTIARY,
      position: { x: 200, y: this._py(720) },
    });
    scene.addChild(tapHint);

    const startBtn = new Shape({
      rect: { width: 200, height: 56 },
      cornerRadius: 28,
      fillColor: START_BUTTON_BG,
      position: { x: 200, y: this._py(670) },
    });
    scene.addChild(startBtn);

    const startLabel = new Label({
      text: "START",
      fontSize: 22,
      fontColor: BUTTON_TEXT,
      position: { x: 200, y: this._py(670) },
    });
    scene.addChild(startLabel);

    const tapOverlay = new Shape({
      rect: { width: GAME_WIDTH, height: this._H },
      fillColor: [0, 0, 0, 0.01],
      position: { x: GAME_WIDTH / 2, y: this._H / 2 },
      isUserInteractionEnabled: true,
      zPosition: 10,
    });
    scene.addChild(tapOverlay);

    tapOverlay.onTapDown(() => {
      console.log("[pvt-ba] scene:countdown");
      this.presentScene("countdown", Transition.none());
    });
  }

  // ─── Countdown Scene ─────────────────────────────────────

  _buildCountdownScene() {
    const scene = new Scene({ name: "countdown", backgroundColor: SCENE_BG });
    this.addScene(scene);

    const circle = new Shape({
      circleOfRadius: 80,
      fillColor: WebColors.RoyalBlue,
      position: { x: 200, y: this._py(340) },
    });
    scene.addChild(circle);

    const numberLabel = new Label({
      name: "countdownNumber",
      text: "",
      fontSize: 50,
      fontColor: WebColors.White,
      position: { x: 200, y: this._py(340) },
    });
    scene.addChild(numberLabel);

    scene.addChild(
      new Label({
        text: "GET READY",
        fontSize: 32,
        fontColor: TEXT_PRIMARY,
        position: { x: 200, y: this._py(470) },
      }),
    );

    const self = this;
    scene.onAppear(() => {
      numberLabel.text = "3";
      scene.run(
        Action.sequence([
          Action.wait({ duration: 1000 }),
          Action.custom({ callback: () => { numberLabel.text = "2"; } }),
          Action.wait({ duration: 1000 }),
          Action.custom({ callback: () => { numberLabel.text = "1"; } }),
          Action.wait({ duration: 1000 }),
          Action.custom({
            callback: () => {
              self.presentScene("trial", Transition.none());
            },
          }),
        ]),
      );
    });
  }

  _buildTrialScene() {
    const scene = new Scene({ name: "trial", backgroundColor: SCENE_BG });
    this.addScene(scene);

    const stimulusBox = new Shape({
      name: "stimulusBox",
      rect: { width: 260, height: 110 },
      cornerRadius: 14,
      fillColor: STIMULUS_BOX_BG,
      strokeColor: STIMULUS_BOX_BORDER,
      lineWidth: 2,
      position: { x: 200, y: this._py(350) },
    });
    scene.addChild(stimulusBox);

    const counterLabel = new Label({
      name: "counterLabel",
      text: "",
      fontSize: 56,
      fontColor: GREEN,
      position: { x: 200, y: this._py(350) },
    });
    scene.addChild(counterLabel);

    const feedbackLabel = new Label({
      name: "feedbackLabel",
      text: "",
      fontSize: 20,
      fontColor: TEXT_SECONDARY,
      position: { x: 200, y: this._py(450) },
    });
    scene.addChild(feedbackLabel);

    const statusLabel = new Label({
      name: "statusLabel",
      text: "",
      fontSize: 14,
      fontColor: TEXT_TERTIARY,
      position: { x: 200, y: this._py(750) },
    });
    scene.addChild(statusLabel);

    const tapArea = new Shape({
      name: "tapArea",
      rect: { width: GAME_WIDTH, height: this._H },
      fillColor: [0, 0, 0, 0.01],
      position: { x: GAME_WIDTH / 2, y: this._H / 2 },
      isUserInteractionEnabled: true,
      zPosition: 10,
    });
    scene.addChild(tapArea);

    tapArea.onTapDown(() => {
      this._handleTap();
    });

    scene.onAppear(() => {
      console.log("[pvt-ba] trial:started");
      this._testStartTime = Timer.now();
      this._attachDivTapListener();
      this._beginTrial();
    });
  }

  _buildEndScene() {
    const scene = new Scene({ name: "end", backgroundColor: SCENE_BG });
    this.addScene(scene);

    const title = new Label({
      text: "Test Complete",
      fontSize: 28,
      fontColor: TEXT_PRIMARY,
      position: { x: 200, y: this._py(340) },
    });
    scene.addChild(title);

    const subtitle = new Label({
      text: "Thank you for participating.",
      fontSize: 18,
      fontColor: TEXT_SECONDARY,
      position: { x: 200, y: this._py(400) },
      preferredMaxLayoutWidth: 340,
    });
    scene.addChild(subtitle);

    const self = this;
    scene.onAppear(() => {
      scene.run(
        Action.sequence([
          Action.wait({ duration: 3000 }),
          Action.custom({
            callback: () => {
              self.end();
            },
          }),
        ]),
      );
    });
  }

  _buildResultsScene() {
    const scene = new Scene({ name: "results", backgroundColor: SCENE_BG });
    this.addScene(scene);

    const resultTitle = new Label({
      name: "resultTitle",
      text: "Test Complete",
      fontSize: 28,
      fontColor: TEXT_PRIMARY,
      position: { x: 200, y: this._py(120) },
    });
    scene.addChild(resultTitle);

    // Traffic light circles
    const lightGreen = new Shape({
      name: "lightGreen",
      circleOfRadius: 40,
      fillColor: [60, 60, 60, 1],
      position: { x: 200, y: this._py(280) },
    });
    scene.addChild(lightGreen);

    const lightYellow = new Shape({
      name: "lightYellow",
      circleOfRadius: 40,
      fillColor: [60, 60, 60, 1],
      position: { x: 200, y: this._py(390) },
    });
    scene.addChild(lightYellow);

    const lightRed = new Shape({
      name: "lightRed",
      circleOfRadius: 40,
      fillColor: [60, 60, 60, 1],
      position: { x: 200, y: this._py(500) },
    });
    scene.addChild(lightRed);

    const lightLabelGreen = new Label({
      text: "HIGH",
      fontSize: 16,
      fontColor: TEXT_TERTIARY,
      position: { x: 300, y: this._py(280) },
    });
    scene.addChild(lightLabelGreen);

    const lightLabelYellow = new Label({
      text: "MEDIUM",
      fontSize: 16,
      fontColor: TEXT_TERTIARY,
      position: { x: 300, y: this._py(390) },
    });
    scene.addChild(lightLabelYellow);

    const lightLabelRed = new Label({
      text: "LOW",
      fontSize: 16,
      fontColor: TEXT_TERTIARY,
      position: { x: 300, y: this._py(500) },
    });
    scene.addChild(lightLabelRed);

    const classLabel = new Label({
      name: "classificationLabel",
      text: "",
      fontSize: 24,
      fontColor: TEXT_PRIMARY,
      position: { x: 200, y: this._py(600) },
    });
    scene.addChild(classLabel);

    const statsLabel = new Label({
      name: "statsLabel",
      text: "",
      fontSize: 16,
      fontColor: TEXT_TERTIARY,
      position: { x: 200, y: this._py(670) },
      preferredMaxLayoutWidth: 340,
    });
    scene.addChild(statsLabel);

    scene.onAppear(() => {
      const classification = this._algorithm.getClassification();
      const posteriors = this._algorithm.getPosteriors();

      const classLabelNode = scene.descendants.filter(
        (n) => n.name === "classificationLabel",
      )[0];
      const statsNode = scene.descendants.filter(
        (n) => n.name === "statsLabel",
      )[0];
      const greenNode = scene.descendants.filter(
        (n) => n.name === "lightGreen",
      )[0];
      const yellowNode = scene.descendants.filter(
        (n) => n.name === "lightYellow",
      )[0];
      const redNode = scene.descendants.filter(
        (n) => n.name === "lightRed",
      )[0];

      if (classification === Classification.HIGH) {
        greenNode.fillColor = GREEN;
        classLabelNode.fontColor = GREEN;
        classLabelNode.text = "Vigilance: HIGH";
      } else if (classification === Classification.MEDIUM) {
        yellowNode.fillColor = YELLOW;
        classLabelNode.fontColor = YELLOW;
        classLabelNode.text = "Vigilance: MEDIUM";
      } else {
        redNode.fillColor = RED;
        classLabelNode.fontColor = RED;
        classLabelNode.text = "Vigilance: LOW";
      }

      const elapsed = Timer.now() - this._testStartTime;
      const secs = (elapsed / 1000).toFixed(1);
      statsNode.text =
        `Trials: ${this._algorithm.getTrialCount()}  |  ` +
        `LpFS: ${this._algorithm.getLpfsCount()}  |  ` +
        `Time: ${secs}s`;

      // End the game after a brief viewing period
      const self = this;
      scene.run(
        Action.sequence([
          Action.wait({ duration: 4000 }),
          Action.custom({
            callback: () => {
              self.end();
            },
          }),
        ]),
      );
    });
  }

  /**
   * @param {number} feedbackConsumedMs - time already consumed by feedback
   *   display (part of the ISI per the paper). 0 for the first trial.
   */
  _beginTrial(feedbackConsumedMs = 0) {
    // The time limit is applied in _recordTrial, so that whichever trial
    // ends the test also carries the classification.
    if (this._testEnded) return;

    this._stimulusActive = false;
    this._waitingForISI = true;
    this._responded = false;
    this._stimulusOnsetTime = 0;

    const counterLabel = this._getNode("counterLabel");
    const feedbackLabel = this._getNode("feedbackLabel");
    counterLabel.text = "";
    feedbackLabel.text = "";

    const minISI = this.getParameter("min_isi_ms");
    const maxISI = this.getParameter("max_isi_ms");
    this._currentISI = RandomDraws.singleFromRange(minISI, maxISI);

    // Per the paper, ISI (1-4s) INCLUDES the feedback interval (1s).
    // Subtract time already consumed by feedback display.
    const waitMs = Math.max(0, this._currentISI - feedbackConsumedMs);

    const self = this;
    const trialScene = this._getScene("trial");
    trialScene.removeAllActions();

    trialScene.run(
      Action.sequence([
        Action.wait({ duration: waitMs }),
        Action.custom({
          callback: () => {
            self._showStimulus();
          },
        }),
      ]),
      "isi-wait",
    );
  }

  _showStimulus() {
    if (this._testEnded || this._responded) return;

    this._waitingForISI = false;
    this._stimulusActive = true;

    Timer.startNew("trialRT");
    this._stimulusOnsetTime = Timer.now();

    this._startCounter();

    // Set a max response window (30s) — if no response, treat as lapse
    const self = this;
    const trialScene = this._getScene("trial");
    trialScene.run(
      Action.sequence([
        Action.wait({ duration: 30000 }),
        Action.custom({
          callback: () => {
            if (self._stimulusActive && !self._responded) {
              self._recordTrial(null);
            }
          },
        }),
      ]),
      "timeout",
    );
  }

  _startCounter() {
    const counterLabel = this._getNode("counterLabel");
    const self = this;

    if (this._counterInterval) {
      clearInterval(this._counterInterval);
    }

    const updateCounter = () => {
      if (!self._stimulusActive || self._responded || self._testEnded) {
        clearInterval(self._counterInterval);
        self._counterInterval = null;
        return;
      }
      const ms = Math.round(Timer.now() - self._stimulusOnsetTime);
      counterLabel.text = String(ms);
    };

    updateCounter();
    this._counterInterval = setInterval(updateCounter, 16);
  }

  _handleTap() {
    if (this._testEnded || this._responded) return;

    if (this._waitingForISI) {
      // False start — tapped before stimulus appeared
      this._responded = true;
      const trialScene = this._getScene("trial");
      trialScene.removeAllActions();
      this._recordTrial(-1);
      return;
    }

    if (this._stimulusActive) {
      this._responded = true;
      Timer.stop("trialRT");
      const rt = Timer.elapsed("trialRT");
      Timer.remove("trialRT");

      if (this._counterInterval) {
        clearInterval(this._counterInterval);
        this._counterInterval = null;
      }

      const trialScene = this._getScene("trial");
      try {
        trialScene.removeAction("timeout");
      } catch (_) {
        /* already removed */
      }

      this._recordTrial(rt);
    }
  }

  /**
   * @param {number|null} rt - reaction time in ms, null for timeout, -1 for false start
   */
  _recordTrial(rt) {
    const lapseThreshold = this.getParameter("lapse_threshold_ms");
    const falseStartThreshold = this.getParameter("false_start_threshold_ms");
    const elapsed = Timer.now() - this._testStartTime;
    const timeBin = AdaptiveAlgorithm.timeBinFromElapsed(elapsed);

    let isFalseStart = false;
    let isLapse = false;
    let isTimeout = false;
    let rtValue = rt;

    if (rt === -1) {
      // Tapped during ISI (response without stimulus)
      isFalseStart = true;
      rtValue = null;
    } else if (rt === null) {
      // No response within 30s — counted as lapse with 30s RT per paper
      isLapse = true;
      isTimeout = true;
      rtValue = 30000;
    } else if (rt < falseStartThreshold) {
      isFalseStart = true;
    } else if (rt >= lapseThreshold) {
      isLapse = true;
    }

    const maxDuration = this.getParameter("max_duration_seconds") * 1000;
    const minDuration =
      (Number(this.getParameter("min_duration_seconds")) || 0) * 1000;

    const isLpfs = isFalseStart || isLapse;
    // No early decision before the minimum. At the maximum the LpFS count
    // decides, which also covers a minimum set at or above the maximum.
    this._algorithm.update(
      isLpfs,
      timeBin,
      elapsed >= minDuration && elapsed < maxDuration,
    );
    const posteriors = this._algorithm.getPosteriors();

    // The feedback counts towards the test time, so a response this close to
    // the limit is the last one.
    const isFinal =
      this._algorithm.shouldStop() ||
      elapsed + this.getParameter("feedback_duration_ms") >= maxDuration;

    this.addTrialData("trial_index", this.trialIndex);
    this.addTrialData("rt_ms", rtValue);
    this.addTrialData("isi_ms", this._currentISI);
    this.addTrialData("stimulus_onset_timestamp", this._stimulusOnsetTime || 0);
    this.addTrialData(
      "response_timestamp",
      rtValue !== null && !isTimeout
        ? this._stimulusOnsetTime + rtValue
        : null,
    );
    this.addTrialData("is_lapse", isLapse);
    this.addTrialData("is_false_start", isFalseStart);
    this.addTrialData("cumulative_lpfs", this._algorithm.getLpfsCount());
    this.addTrialData("elapsed_test_time_ms", Math.round(elapsed));
    this.addTrialData("time_bin", timeBin);
    this.addTrialData("posterior_high", +posteriors.HIGH.toFixed(6));
    this.addTrialData("posterior_medium", +posteriors.MEDIUM.toFixed(6));
    this.addTrialData("posterior_low", +posteriors.LOW.toFixed(6));
    this.addTrialData(
      "classification",
      isFinal ? this._algorithm.getClassification() : null,
    );
    this.trialComplete();

    this._showFeedback(rtValue, isFalseStart, isLapse, isFinal, isTimeout);
  }

  _showFeedback(rt, isFalseStart, isLapse, isFinal, isTimeout = false) {
    this._stimulusActive = false;

    const counterLabel = this._getNode("counterLabel");
    const feedbackLabel = this._getNode("feedbackLabel");
    const stimulusBox = this._getNode("stimulusBox");

    if (isFalseStart) {
      counterLabel.text = "TOO EARLY";
      counterLabel.fontSize = 32;
      counterLabel.fontColor = RED;
      feedbackLabel.text = "Wait for the counter";
      feedbackLabel.fontColor = RED;
      stimulusBox.strokeColor = RED;
    } else if (isLapse) {
      const displayRT = isTimeout ? "---" : String(Math.round(rt));
      counterLabel.text = displayRT;
      counterLabel.fontSize = 56;
      counterLabel.fontColor = RED;
      feedbackLabel.text = isTimeout ? "" : "ms";
      feedbackLabel.fontColor = RED;
      stimulusBox.strokeColor = RED;
    } else {
      const lapseThreshold = this.getParameter("lapse_threshold_ms");
      const displayRT = Math.round(rt);
      counterLabel.text = String(displayRT);
      counterLabel.fontSize = 56;

      if (rt < lapseThreshold * 0.7) {
        counterLabel.fontColor = GREEN;
        feedbackLabel.fontColor = GREEN;
        stimulusBox.strokeColor = GREEN;
        feedbackLabel.text = "ms";
      } else {
        counterLabel.fontColor = YELLOW;
        feedbackLabel.fontColor = YELLOW;
        stimulusBox.strokeColor = YELLOW;
        feedbackLabel.text = "ms";
      }
    }

    if (this.getParameter("show_trial_status")) {
      const statusLabel = this._getNode("statusLabel");
      statusLabel.text = `Trial ${this._algorithm.getTrialCount()} | LpFS: ${this._algorithm.getLpfsCount()}`;
    }

    const self = this;
    const feedbackDuration = this.getParameter("feedback_duration_ms");
    const trialScene = this._getScene("trial");

    trialScene.run(
      Action.sequence([
        Action.wait({ duration: feedbackDuration }),
        Action.custom({
          callback: () => {
            counterLabel.fontSize = 56;
            counterLabel.fontColor = GREEN;
            stimulusBox.strokeColor = STIMULUS_BOX_BORDER;
            feedbackLabel.text = "";

            if (isFinal) {
              self._endTest();
            } else {
              // Feedback is part of the ISI per the paper
              self._beginTrial(feedbackDuration);
            }
          },
        }),
      ]),
      "feedback",
    );
  }

  _attachDivTapListener() {
    this._divTapHandler = (e) => {
      this._handleTap();
    };
    const div = document.getElementById("m2c2kit-canvas-div");
    if (div) {
      div.addEventListener("pointerdown", this._divTapHandler);
    }
  }

  _detachDivTapListener() {
    if (this._divTapHandler) {
      const div = document.getElementById("m2c2kit-canvas-div");
      if (div) {
        div.removeEventListener("pointerdown", this._divTapHandler);
      }
      this._divTapHandler = null;
    }
  }

  _endTest() {
    if (this._testEnded) return;
    this._testEnded = true;
    this._detachDivTapListener();

    if (this._counterInterval) {
      clearInterval(this._counterInterval);
      this._counterInterval = null;
    }

    const endScene = this.getParameter("show_results") ? "results" : "end";
    this.presentScene(endScene, Transition.none());
  }

  _getNode(name) {
    const found = this.nodes.filter((n) => n.name === name);
    if (found.length === 0) {
      throw new Error(`Node not found: ${name}`);
    }
    return found[0];
  }

  _getScene(name) {
    return this.sceneManager.scenes.filter((s) => s.name === name)[0];
  }
}
