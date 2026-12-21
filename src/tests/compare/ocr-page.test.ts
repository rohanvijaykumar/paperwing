import { beforeEach, describe, expect, it, vi } from 'vitest';

const { createConfiguredTesseractWorker } = vi.hoisted(() => ({
  createConfiguredTesseractWorker: vi.fn(),
}));

const mockWorker = {
  recognize: vi.fn(),
  terminate: vi.fn(),
};

vi.mock('../../js/utils/tesseract-runtime', () => ({
  createConfiguredTesseractWorker,
}));

import { recognizePageCanvas } from '../../js/compare/engine/ocr-page';

describe('compare OCR page recognition', () => {
  beforeEach(() => {
    createConfiguredTesseractWorker.mockReset();
    mockWorker.recognize.mockReset();
    mockWorker.terminate.mockReset();
    createConfiguredTesseractWorker.mockResolvedValue(mockWorker);
  });

  it('uses the configured Tesseract worker and maps OCR words into compare text items', async () => {
    const progress = vi.fn();
    const canvas = {
      width: 300,
      height: 150,
    } as HTMLCanvasElement;

    mockWorker.recognize.mockResolvedValue({
      data: {
        blocks: [
          {
            paragraphs: [
              {
                lines: [
                  {
                    words: [
                      {
                        text: 'Hello',
                        bbox: { x0: 10, y0: 20, x1: 60, y1: 40 },
                      },
                      {
                        text: 'world',
                        bbox: { x0: 70, y0: 20, x1: 120, y1: 40 },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    });

    const model = await recognizePageCanvas(canvas, 'eng', progress);

    expect(createConfiguredTesseractWorker).toHaveBeenCalledWith(
      'eng',
      1,
      expect.any(Function)
    );
    expect(mockWorker.recognize).toHaveBeenCalledWith(
      canvas,
      {},
      { text: true, blocks: true }
    );
    expect(mockWorker.terminate).toHaveBeenCalledTimes(1);
    expect(model.source).toBe('ocr');
    expect(model.hasText).toBe(true);
    expect(model.plainText).toContain('Hello');
    expect(model.textItems).toHaveLength(1);

    const logger = createConfiguredTesseractWorker.mock
      .calls[0][2] as (message: { status: string; progress: number }) => void;
    logger({ status: 'recognizing text', progress: 0.5 });
    expect(progress).toHaveBeenCalledWith('recognizing text', 0.5);
  });

  it('terminates the worker when compare OCR fails', async () => {
    const canvas = {
      width: 300,
      height: 150,
    } as HTMLCanvasElement;
    mockWorker.recognize.mockRejectedValueOnce(new Error('compare ocr failed'));

    await expect(recognizePageCanvas(canvas, 'eng')).rejects.toThrow(
      'compare ocr failed'
    );

    expect(mockWorker.terminate).toHaveBeenCalledTimes(1);
  });

  it('leaves out words that are the page’s own text read again, and keeps that text', async () => {
    // A scan with a stamp typed along its bottom (#116): Tesseract reads the
    // scan's words and the stamp, one letter misread
    const canvas = { width: 600, height: 800 } as HTMLCanvasElement;
    const word = (text: string, x0: number, y0: number, x1: number) => ({
      text,
      bbox: { x0, y0, x1, y1: y0 + 20 },
    });
    mockWorker.recognize.mockResolvedValue({
      data: {
        blocks: [
          {
            paragraphs: [
              {
                lines: [
                  {
                    words: [
                      word('Quarterly', 50, 100, 150),
                      word('report', 160, 100, 230),
                    ],
                  },
                  {
                    words: [
                      word('CONFIDENTlAL', 50, 760, 200),
                      word('0001234', 210, 760, 290),
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    });
    const stamp = {
      id: 'stamp',
      text: 'CONFIDENTIAL 0001234',
      normalizedText: 'CONFIDENTIAL 0001234',
      rect: { x: 50, y: 758, width: 240, height: 22 },
    };
    const model = await recognizePageCanvas(canvas, 'eng', undefined, [stamp]);
    const words = model.plainText.split(/\s+/);
    expect(words.filter((w) => /0001234/.test(w))).toHaveLength(1);
    expect(model.plainText).toContain('Quarterly report');
    expect(model.plainText).toContain('CONFIDENTIAL 0001234');
    expect(model.plainText).not.toContain('CONFIDENTlAL');
    expect(model.textItems).toContainEqual(stamp);
  });
});
