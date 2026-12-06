#if WINDOWS
using ObsKit.NET.Sources;

namespace Segra.Backend.Games
{
    internal sealed class OcrFrame
    {
        private readonly GameCapture? _capture;
        private readonly byte[]? _pixels;

        public uint Width { get; }
        public uint Height { get; }

        public OcrFrame(GameCapture capture)
        {
            _capture = capture;
            Width = capture.Width;
            Height = capture.Height;
        }

        public OcrFrame(byte[] pixels, uint width, uint height)
        {
            _pixels = pixels;
            Width = width;
            Height = height;
        }

        public Screenshot? TakeScreenshot(uint x, uint y, uint width, uint height)
        {
            if (_capture != null)
            {
                var screenshot = _capture.TakeScreenshot(x, y, width, height);
                return screenshot == null ? null : new Screenshot(screenshot.Pixels, screenshot.Width, screenshot.Height);
            }

            if (x >= Width || y >= Height)
                return null;

            width = Math.Min(width == 0 ? Width : width, Width - x);
            height = Math.Min(height == 0 ? Height : height, Height - y);
            int rowBytes = checked((int)width * 4);
            var crop = new byte[checked(rowBytes * (int)height)];
            for (int row = 0; row < height; row++)
            {
                int offset = checked((int)(((y + row) * Width + x) * 4));
                Buffer.BlockCopy(_pixels!, offset, crop, row * rowBytes, rowBytes);
            }

            return new Screenshot(crop, width, height);
        }

        internal sealed record Screenshot(byte[] Pixels, uint Width, uint Height);
    }
}
#endif
