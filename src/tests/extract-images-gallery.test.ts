import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  isNoImages,
  mimeOf,
  orderNames,
  progressText,
  unzipImages,
} from '../acro/tools/custom/extract-images-gallery';

describe('Extract images: the gallery', () => {
  it('puts the BentoPDF images in number order', () => {
    expect(
      orderNames(['image_10.png', 'image_2.jpeg', 'image_1.png']).map(
        (x) => x.name
      )
    ).toEqual(['image_1.png', 'image_2.jpeg', 'image_10.png']);
  });
  it('knows the image types', () => {
    expect(mimeOf('JPEG')).toBe('image/jpeg');
    expect(mimeOf('png')).toBe('image/png');
    expect(mimeOf('xyz')).toBe('application/octet-stream');
  });
  it('unzips the images in order', async () => {
    const zip = new JSZip();
    zip.file('image_2.jpg', new Uint8Array([1, 2]));
    zip.file('image_1.png', new Uint8Array([3]));
    const blob = await zip.generateAsync({ type: 'blob' });
    const images = await unzipImages(blob);
    expect(images.map((i) => [i.name, i.n, i.ext, i.blob.type])).toEqual([
      ['image_1.png', 1, 'png', 'image/png'],
      ['image_2.jpg', 2, 'jpg', 'image/jpeg'],
    ]);
  });
  it('says the page progress in Paperwing words', () => {
    expect(progressText('Loading PDF processor...')).toBe('Loading…');
    expect(progressText('Extracting images from report.pdf...')).toBe(
      'Extracting images from report.pdf…'
    );
    expect(progressText('Creating ZIP archive...')).toBe('Saving…');
  });
  it('recognises No Images Found', () => {
    expect(
      isNoImages('No embedded images were found in the selected PDF(s).')
    ).toBe(true);
    expect(isNoImages('Something else')).toBe(false);
  });
});
