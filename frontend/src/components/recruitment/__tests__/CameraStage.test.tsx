import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import CameraStage, { type StageState } from '../CameraStage';

const model = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: vi.fn().mockResolvedValue({}) },
  FaceLandmarker: { createFromOptions: model.load },
}));

const drawImage = vi.fn();
const getUserMedia = vi.fn();
let photo: { width: number; height: number } | undefined;

beforeEach(() => {
  photo = undefined;
  drawImage.mockReset();
  getUserMedia
    .mockReset()
    .mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] });
  model.load
    .mockReset()
    .mockResolvedValue({ close: vi.fn(), detectForVideo: vi.fn() });
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
  } as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    done,
  ) {
    photo = { width: this.width, height: this.height };
    done(new Blob(['jpeg']));
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

function open() {
  const close = vi.fn();
  let state: StageState | undefined;
  const { container } = render(
    <CameraStage close={close}>
      {(next) => {
        state = next;
        return null;
      }}
    </CameraStage>,
  );
  return { close, video: container.querySelector('video')!, now: () => state! };
}
const named = (name: string) => Object.assign(new Error(name), { name });

it.each([
  ['NotFoundError', /Không tìm thấy camera/],
  ['NotSupportedError', /Không mở được camera/],
  ['NotReadableError', /ứng dụng khác/],
  ['NotAllowedError', /quyền|Cho phép/],
])('explains %s without offering to pick a photo', async (name, text) => {
  getUserMedia.mockRejectedValue(named(name));
  const { close } = open();
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(close.mock.calls[0][0]).toMatch(text);
  expect(close.mock.calls[0][0]).not.toMatch(/ảnh/);
});

it('does not blame the camera when face detection fails to load', async () => {
  model.load.mockRejectedValue(new Error('Failed to fetch'));
  const { close } = open();
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(close.mock.calls[0][0]).toMatch(/nhận diện khuôn mặt/);
  expect(close.mock.calls[0][0]).not.toMatch(/mở (được )?camera|ảnh/);
});

it.each([
  [1280, 720, 320, 180],
  [640, 480, 320, 240],
])(
  'keeps the whole %ix%i picture in the photo',
  async (videoWidth, videoHeight, width, height) => {
    const { video, now } = open();
    for (const [key, value] of Object.entries({
      videoWidth,
      videoHeight,
      readyState: 4,
    }))
      Object.defineProperty(video, key, { value });
    await waitFor(() => expect(now().stream).toBeDefined());
    await act(async () => {
      expect(await now().capture()).toBeInstanceOf(Blob);
    });
    // The warnings look at the whole picture, so the photo must show it too.
    expect(drawImage).toHaveBeenCalledWith(
      video,
      0,
      0,
      videoWidth,
      videoHeight,
      0,
      0,
      width,
      height,
    );
    expect(photo).toEqual({ width, height });
  },
);

it('looks for faces in the picture as shown, not in the raw video', async () => {
  const detectForVideo = vi
    .fn()
    .mockReturnValue({ faceLandmarks: [], faceBlendshapes: [] });
  model.load.mockResolvedValue({ close: vi.fn(), detectForVideo });
  vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({
    drawImage,
    getImageData: () => ({ data: new Uint8ClampedArray(48 * 36 * 4) }),
  } as never);
  const { video } = open();
  for (const [key, value] of Object.entries({
    videoWidth: 640,
    videoHeight: 480,
    readyState: 4,
  }))
    Object.defineProperty(video, key, { value });
  await waitFor(() => expect(detectForVideo).toHaveBeenCalled());
  // Chrome may cut a wide camera to 640x480, and MediaPipe ignores that cut.
  const picture = detectForVideo.mock.calls[0][0] as HTMLCanvasElement;
  expect(picture).toBeInstanceOf(HTMLCanvasElement);
  expect([picture.width, picture.height]).toEqual([640, 480]);
  expect(drawImage).toHaveBeenCalledWith(video, 0, 0, 640, 480);
});
