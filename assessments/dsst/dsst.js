import {
  Game,
  Action,
  Scene,
  Shape,
  Label,
  Sprite,
  Timer,
  Transition,
} from "@m2c2kit/core";
import { SYMBOL_SETS, symbolImages } from "./symbols.js?v=1";

// Palette follows the original OCTAL DSST (mid-grey screen, gold prompts)
const SCENE_BG = [128, 128, 128, 1];
const WHITE = [255, 255, 255, 1];
const BLACK = [0, 0, 0, 1];
const GOLD = [255, 215, 0, 1];
const BUTTON_BG = [211, 211, 211, 1];
const NO_FILL = [0, 0, 0, 0];

const GAME_WIDTH = 400;
const GAME_HEIGHT = 800;
const CENTER_X = GAME_WIDTH / 2;

const N_SYMBOLS = 9;
const CELL_WIDTH = 42;
const CELL_HEIGHT = 56;
const KEY_DIGIT_Y = 70;
const KEY_SYMBOL_Y = 106;
const TIME_LEFT_Y = 230;
const PROMPT_Y = 325;
const POINTER_Y = 364;
const ROW_SYMBOL_Y = 410;
const ROW_RESPONSE_Y = ROW_SYMBOL_Y + CELL_HEIGHT;

// Digit buttons: one row under the symbol row, or a 3x3 phone-style keypad
const KEYPADS = {
  row: {
    hintY: 575,
    size: { width: 38, height: 64 },
    position: (i) => ({ x: columnX(i), y: 640 }),
  },
  grid: {
    hintY: 530,
    size: { width: 112, height: 66 },
    position: (i) => ({ x: CENTER_X + ((i % 3) - 1) * 120, y: 590 + Math.floor(i / 3) * 74 }),
  },
};

// Timings of the original
const PRACTICE_END_MS = 500;
const TIME_UP_MS = 1000;
const END_SCREEN_MS = 2000;
const CLOCK_TICK_MS = 50;
const PRESS_FLASH_MS = 120;

const columnX = (i) => CENTER_X + (i - (N_SYMBOLS - 1) / 2) * CELL_WIDTH;

function shuffle(array) {
  const a = array.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Dsst extends Game {
  constructor() {
    const defaultParameters = {
      duration_seconds: {
        default: 120,
        type: "number",
        description: "Length of the timed test block in seconds",
      },
      randomize_key: {
        default: false,
        type: "boolean",
        description:
          "Whether to draw a new symbol-digit key for the test block in every session. By default the key is the same for everyone, as in the original; use true for repeated testing.",
      },
      keypad: {
        default: "row",
        type: "string",
        enum: ["row", "grid"],
        description:
          "Layout of the digit buttons: `row` (one row of 9, as in the original) or `grid` (3x3 keypad with larger buttons, easier to hit on a phone). Use one layout per study, because it can affect scores.",
      },
      show_tutorial: {
        default: true,
        type: "boolean",
        description: "Whether to show the instructions and the 9-item untimed practice row before the test",
      },
    };

    // Same scale m2c2kit uses to fit the game in the window
    const screenScale = Math.min(window.innerWidth / GAME_WIDTH, window.innerHeight / GAME_HEIGHT);

    super({
      name: "DSST",
      id: "dsst",
      publishUuid: "b3c1f5a4-6d0e-4f7b-8a35-9e2c47d1f806",
      version: "1.0.0",
      shortDescription:
        "Digit Symbol Substitution Test: report the digit paired with each symbol, as many as possible in 120 seconds",
      width: GAME_WIDTH,
      height: GAME_HEIGHT,
      stretch: true,
      fonts: [{ fontName: "roboto", url: "fonts/roboto/Roboto-Regular.ttf" }],
      images: symbolImages(screenScale),
      trialSchema: {
        trial_index: { type: "integer", description: "0-based response index within the session" },
        block: { type: "string", description: "'practice' or 'test'" },
        block_trial_index: { type: "integer", description: "0-based response index within the block" },
        row_index: { type: "integer", description: "0-based index of the row of 9 symbols within the block" },
        position: { type: "integer", description: "0-based position of the symbol within its row" },
        symbol: { type: "string", description: "Name of the symbol shown" },
        correct_digit: { type: "integer", description: "Digit paired with the symbol in the key (1-9)" },
        response_digit: { type: "integer", description: "Digit the participant chose (1-9)" },
        correct: { type: "boolean", description: "Whether the response matches the key" },
        rt_ms: {
          type: "number",
          description: "Time since the symbol became the current one (block start or previous response) in ms",
        },
        block_time_ms: { type: "number", description: "Time of the response since the block started in ms" },
        stimulus_onset_timestamp: {
          type: "number",
          description: "performance.now() when the symbol became the current one",
        },
        response_timestamp: { type: "number", description: "performance.now() at the response" },
        duration_seconds: { type: "number", description: "Setting used: length of the timed block in seconds" },
        randomize_key: { type: "boolean", description: "Setting used: whether the test key was drawn at random" },
        keypad: { type: "string", description: "Setting used: digit button layout, 'row' or 'grid'" },
        show_tutorial: { type: "boolean", description: "Setting used: whether instructions and practice were shown" },
        elapsed_test_time_ms: {
          type: "number",
          description: "Time since the first symbol of the session was shown in ms",
        },
      },
      parameters: defaultParameters,
    });
    this._symbolScale = 1 / screenScale;
  }

  async initialize() {
    await super.initialize();

    this._block = "practice";
    this._key = [];
    this._row = [];
    this._rowIndex = 0;
    this._position = 0;
    this._trialIndex = 0;
    this._blockTrial = 0;
    this._blockStart = 0;
    this._sessionStart = null;
    this._onset = 0;
    this._accepting = false;

    const seconds = this.getParameter("duration_seconds");
    const tutorial = this.getParameter("show_tutorial");

    // The entry scene is the first one added
    if (tutorial) {
      this._buildTextScene({
        name: "instructions",
        text:
          "At the top of the next screen, you will see 9 symbols, each with a number above it.\n\n" +
          "Below, you will see a row of symbols. For each symbol, tap the number that goes with it.\n\n" +
          "Please be as accurate and as fast as you can.\n\nLet's try it out.",
        button: "Continue",
        onPress: () => this._startBlock("practice"),
      });
    }
    this._buildTextScene({
      name: "ready",
      text:
        (tutorial ? "Well done. Thank you.\n\nThe next part uses new symbols.\n\n" : "") +
        `Answer as many as you can in ${seconds} seconds.\n\nAre you ready to start?`,
      button: "I am ready",
      onPress: () => this.presentScene("countdown", Transition.none()),
    });
    this._buildCountdownScene();
    this._buildTaskScene();
    this._buildEndScene();
  }

  /** The parameter values this session runs with, defaults included. */
  settings() {
    const names = ["duration_seconds", "randomize_key", "keypad", "show_tutorial"];
    return Object.fromEntries(names.map((name) => [name, this.getParameter(name)]));
  }

  // ---------- scenes ----------

  _addLabel(scene, text, y, options = {}) {
    const label = new Label({
      text,
      fontSize: 22,
      fontColor: WHITE,
      position: { x: CENTER_X, y },
      ...options,
    });
    scene.addChild(label);
    return label;
  }

  _buildTextScene({ name, text, button, onPress }) {
    const scene = new Scene({ name, backgroundColor: SCENE_BG });
    this.addScene(scene);
    this._addLabel(scene, text, 330, { preferredMaxLayoutWidth: 330 });
    const shape = new Shape({
      rect: { width: 240, height: 56 },
      cornerRadius: 8,
      fillColor: BUTTON_BG,
      position: { x: CENTER_X, y: 640 },
      isUserInteractionEnabled: true,
    });
    shape.addChild(new Label({ text: button, fontSize: 24, fontColor: BLACK }));
    shape.onTapDown(onPress);
    scene.addChild(shape);
  }

  _buildCountdownScene() {
    const scene = new Scene({ name: "countdown", backgroundColor: SCENE_BG });
    this.addScene(scene);
    const label = this._addLabel(scene, "3", 400, { fontSize: 120 });
    const show = (text) => Action.custom({ callback: () => { label.text = text; } });
    const second = () => Action.wait({ duration: 1000 });
    scene.onAppear(() => {
      scene.run(
        Action.sequence([
          show("3"), second(), show("2"), second(), show("1"), second(),
          Action.custom({ callback: () => this._startBlock("test") }),
        ]),
      );
    });
  }

  _buildEndScene() {
    const scene = new Scene({ name: "end", backgroundColor: SCENE_BG });
    this.addScene(scene);
    this._addLabel(scene, "Thank you. The task is finished.", 400, { preferredMaxLayoutWidth: 330 });
    scene.onAppear(() => this._after(scene, END_SCREEN_MS, () => this.end()));
  }

  _buildTaskScene() {
    const scene = new Scene({ name: "task", backgroundColor: SCENE_BG });
    this.addScene(scene);
    this._taskScene = scene;
    this._keySprites = [];
    this._rowSprites = [];
    this._responseLabels = [];
    const keypad = KEYPADS[this.getParameter("keypad")];

    for (let i = 0; i < N_SYMBOLS; i++) {
      const x = columnX(i);
      this._addLabel(scene, String(i + 1), KEY_DIGIT_Y, { position: { x, y: KEY_DIGIT_Y } });
      this._keySprites.push(this._addSprite(scene, x, KEY_SYMBOL_Y));
      this._addCell(scene, x, ROW_SYMBOL_Y, BLACK);
      this._addCell(scene, x, ROW_RESPONSE_Y, BLACK);
      this._rowSprites.push(this._addSprite(scene, x, ROW_SYMBOL_Y));
      this._responseLabels.push(
        this._addLabel(scene, "", ROW_RESPONSE_Y, { position: { x, y: ROW_RESPONSE_Y } }),
      );
      this._addDigitButton(scene, i + 1, keypad);
    }

    this._highlight = this._addCell(scene, columnX(0), ROW_SYMBOL_Y, GOLD, 3);
    this._highlight.zPosition = 10;
    this._prompt = this._addLabel(scene, "Which number goes\nwith this symbol?", PROMPT_Y, {
      fontSize: 17,
      fontColor: GOLD,
    });
    this._pointer = new Shape({
      rect: { width: 2, height: 14 },
      fillColor: GOLD,
      position: { x: columnX(0), y: POINTER_Y },
    });
    scene.addChild(this._pointer);
    this._timeLeft = this._addLabel(scene, "", TIME_LEFT_Y, { fontColor: GOLD, fontSize: 20 });
    this._addLabel(scene, "Choose one of these buttons to answer", keypad.hintY, {
      fontSize: 17,
      fontColor: GOLD,
    });

    scene.onAppear(() => this._beginBlock());
  }

  _addSprite(scene, x, y) {
    const sprite = new Sprite({
      imageName: SYMBOL_SETS.test[0],
      position: { x, y },
      scale: this._symbolScale,
      zPosition: 5,
    });
    scene.addChild(sprite);
    return sprite;
  }

  _addCell(scene, x, y, strokeColor, lineWidth = 1.5) {
    const cell = new Shape({
      rect: { width: CELL_WIDTH, height: CELL_HEIGHT },
      fillColor: NO_FILL,
      strokeColor,
      lineWidth,
      position: { x, y },
    });
    scene.addChild(cell);
    return cell;
  }

  _addDigitButton(scene, digit, keypad) {
    const button = new Shape({
      rect: keypad.size,
      cornerRadius: 5,
      fillColor: BUTTON_BG,
      position: keypad.position(digit - 1),
      isUserInteractionEnabled: true,
    });
    button.addChild(new Label({ text: String(digit), fontSize: 24, fontColor: BLACK }));
    button.onTapDown(() => {
      if (!this._accepting) return;
      button.fillColor = WHITE;
      button.removeAllActions();
      this._after(button, PRESS_FLASH_MS, () => { button.fillColor = BUTTON_BG; });
      this._respond(digit);
    });
    scene.addChild(button);
  }

  _after(node, duration, callback) {
    node.run(Action.sequence([Action.wait({ duration }), Action.custom({ callback })]));
  }

  // ---------- task flow ----------

  _startBlock(block) {
    this._block = block;
    this._key = SYMBOL_SETS[block];
    if (block === "test" && this.getParameter("randomize_key")) this._key = shuffle(this._key);
    this._key.forEach((symbol, i) => { this._keySprites[i].imageName = symbol; });
    this._rowIndex = 0;
    this._blockTrial = 0;
    this._timeLeft.text = block === "test" ? this._timeLeftText(0) : "";
    this._showRow();
    this.presentScene("task", Transition.none());
  }

  /** The block's clock starts when the task screen appears. */
  _beginBlock() {
    this._blockStart = Timer.now();
    this._sessionStart ??= this._blockStart;
    this._onset = this._blockStart;
    this._accepting = true;
    if (this._block !== "test") return;
    this._taskScene.run(
      Action.repeatForever({
        action: Action.sequence([
          Action.wait({ duration: CLOCK_TICK_MS }),
          Action.custom({ callback: () => this._tick() }),
        ]),
      }),
      "clock",
    );
  }

  _remainingMs(elapsed) {
    return this.getParameter("duration_seconds") * 1000 - elapsed;
  }

  _timeLeftText(elapsed) {
    return `${Math.ceil(this._remainingMs(elapsed) / 1000)} seconds left`;
  }

  _tick() {
    if (!this._accepting) return;
    const elapsed = Timer.now() - this._blockStart;
    if (this._remainingMs(elapsed) > 0) {
      this._timeLeft.text = this._timeLeftText(elapsed);
      return;
    }
    this._timeLeft.text = "Time's up!";
    this._endBlock(TIME_UP_MS, "end");
  }

  _showRow() {
    this._row = shuffle(this._key);
    this._row.forEach((symbol, i) => {
      this._rowSprites[i].imageName = symbol;
      this._responseLabels[i].text = "";
    });
    this._setPosition(0);
    this._setMarkerHidden(false);
  }

  _setPosition(position) {
    this._position = position;
    const x = columnX(position);
    this._highlight.position.x = x;
    this._pointer.position.x = x;
    // Keep the prompt on screen at the outer columns
    this._prompt.position.x = Math.min(Math.max(x, 80), GAME_WIDTH - 80);
  }

  _setMarkerHidden(hidden) {
    for (const node of [this._highlight, this._pointer, this._prompt]) node.hidden = hidden;
  }

  _respond(digit) {
    const now = Timer.now();
    const blockTime = now - this._blockStart;
    // A tap between the deadline and the next clock tick is too late
    if (this._block === "test" && this._remainingMs(blockTime) <= 0) return;

    const symbol = this._row[this._position];
    const correctDigit = this._key.indexOf(symbol) + 1;
    this._responseLabels[this._position].text = String(digit);

    this.addTrialData("trial_index", this._trialIndex++);
    this.addTrialData("block", this._block);
    this.addTrialData("block_trial_index", this._blockTrial++);
    this.addTrialData("row_index", this._rowIndex);
    this.addTrialData("position", this._position);
    this.addTrialData("symbol", symbol);
    this.addTrialData("correct_digit", correctDigit);
    this.addTrialData("response_digit", digit);
    this.addTrialData("correct", digit === correctDigit);
    this.addTrialData("rt_ms", Math.round(now - this._onset));
    this.addTrialData("block_time_ms", Math.round(blockTime));
    this.addTrialData("stimulus_onset_timestamp", this._onset);
    this.addTrialData("response_timestamp", now);
    for (const [name, value] of Object.entries(this.settings())) this.addTrialData(name, value);
    this.addTrialData("elapsed_test_time_ms", Math.round(now - this._sessionStart));
    this.trialComplete();

    this._onset = now;
    if (this._position + 1 < N_SYMBOLS) {
      this._setPosition(this._position + 1);
    } else if (this._block === "test") {
      this._rowIndex++;
      this._showRow();
    } else {
      this._endBlock(PRACTICE_END_MS, "ready");
    }
  }

  _endBlock(delayMs, nextScene) {
    this._accepting = false;
    this._setMarkerHidden(true);
    this._taskScene.removeAction("clock");
    this._after(this._taskScene, delayMs, () => this.presentScene(nextScene, Transition.none()));
  }
}
