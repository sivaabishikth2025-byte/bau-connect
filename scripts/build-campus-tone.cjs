// Run from the repo root with node scripts/build-campus-tone.cjs after editing campusTone.
const { readFileSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { compileFunction } = require("node:vm");

const root = path.resolve(__dirname, "..");
const filename = path.join(root, "src/lib/campus-alert-sound.ts");
const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const tone = {};
compileFunction(outputText, ["exports"], { filename })(tone);

const sampleRate = 22050;
// Three four-note bursts in a single notification, with no trailing six-second pause.
const samples = new Float32Array(sampleRate * 13.6);
tone.campusTone(samples, sampleRate);
const pcmLength = samples.length * 2;
const wave = Buffer.alloc(44 + pcmLength);
wave.write("RIFF", 0);
wave.writeUInt32LE(36 + pcmLength, 4);
wave.write("WAVEfmt ", 8);
wave.writeUInt32LE(16, 16);
wave.writeUInt16LE(1, 20); // Linear PCM
wave.writeUInt16LE(1, 22); // Mono
wave.writeUInt32LE(sampleRate, 24);
wave.writeUInt32LE(sampleRate * 2, 28);
wave.writeUInt16LE(2, 32);
wave.writeUInt16LE(16, 34);
wave.write("data", 36);
wave.writeUInt32LE(pcmLength, 40);
samples.forEach((sample, i) => wave.writeInt16LE(Math.round(sample * 32767), 44 + i * 2));
const output = path.join(root, "ios/App/App/BAUCampusAlert.wav");
if (process.argv.includes("--check")) {
  if (!readFileSync(output).equals(wave)) throw Error("Regenerate BAUCampusAlert.wav");
} else {
  writeFileSync(output, wave);
}
