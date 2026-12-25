'use client';
import { useEffect, useState } from 'react';

/** Root mean square of one block of samples, 0 for silence. */
export function loudness(samples: Float32Array) {
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.sqrt(sum / (samples.length || 1));
}
// Speech sits well above this; a muted or dead microphone stays near zero.
export const AUDIBLE = 0.015;

/** Live microphone level, and whether it has clearly been heard at least once. */
export function useMicLevel(stream?: MediaStream) {
  const [level, setLevel] = useState(0);
  const [heard, setHeard] = useState(false);
  useEffect(() => {
    if (!stream || !stream.getAudioTracks().length) return;
    const audio = new AudioContext();
    void audio.resume();
    const source = audio.createMediaStreamSource(stream);
    const analyser = audio.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    let run = 0;
    const timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      const value = loudness(samples);
      setLevel(value);
      // Three readings in a row, so a single click or knock does not count.
      run = value >= AUDIBLE ? run + 1 : 0;
      if (run >= 3) setHeard(true);
    }, 100);
    return () => {
      clearInterval(timer);
      source.disconnect();
      void audio.close();
    };
  }, [stream]);
  return { level, heard };
}
