#if WINDOWS
using System.Diagnostics;
using Segra.Backend.App;
using Segra.Backend.Core.Models;
using Segra.Backend.Games;
using Segra.Backend.Shared;
using Serilog;

namespace Segra.Backend.Media
{
    internal static class SessionBookmarkScan
    {
        private static readonly SemaphoreSlim ScanSlot = new(1);

        internal static async Task RunAsync(string contentId, string? gameOverride)
        {
            var session = AppState.Instance.Content.FirstOrDefault(c => c.Id == contentId && c.Type == Content.ContentType.Session);
            if (session == null)
                return;

            if (!await ScanSlot.WaitAsync(0))
            {
                await MessageService.ShowModal("Bookmark scan in progress", "Wait for the current session scan to finish.");
                return;
            }

            using var work = BackgroundWork.Begin();
            string id = Guid.NewGuid().ToString();
            Task Report(int progress, string status, string message) =>
                MessageService.SendFrontendMessage("AiProgress", new HighlightProgressMessage
                {
                    Id = id, Content = session, Progress = progress, Status = status, Message = message
                });

            try
            {
                using var detector = GameIntegrationService.CreateSessionDetector(session, gameOverride);
                if (detector == null)
                {
                    await MessageService.ShowModal("Bookmark detection unavailable",
                        "Choose a supported game in Detect Bookmarks to scan this session.");
                    return;
                }

                await Report(0, "processing", "Detecting bookmarks in saved footage...");
                var bookmarks = await ReadFramesAsync(session.FilePath, detector,
                    progress => Report(progress, "processing", "Detecting bookmarks in saved footage..."));

                int addedCount = 0;
                if (bookmarks.Count > 0 && !await ContentService.UpdateBookmarks(contentId, existing =>
                {
                    // Check against saved markers so a second scan does not add duplicates.
                    var added = bookmarks.Where(bookmark => !existing.Any(marker =>
                        marker.Type == bookmark.Type && (marker.Time - bookmark.Time).Duration() <= TimeSpan.FromSeconds(1))).ToList();
                    existing.AddRange(added);
                    existing.Sort((first, second) => first.Time.CompareTo(second.Time));
                    addedCount = added.Count;
                }))
                {
                    throw new IOException("The detected bookmarks could not be saved.");
                }

                await Report(100, "done", "Bookmark scan complete");
                string message = addedCount > 0
                    ? $"Added {addedCount} bookmark(s) to the session. Open it to review the detected moments."
                    : bookmarks.Count > 0 ? "The detected bookmarks are already saved." : "No gameplay events were detected in this footage.";
                await MessageService.ShowModal("Bookmark scan complete", message);
            }
            catch (Exception ex)
            {
                Log.Error(ex, "Could not detect bookmarks in {Path}", session.FilePath);
                await Report(-1, "error", "Bookmark detection failed");
                await MessageService.ShowModal("Bookmark detection failed", ex.Message, "error");
            }
            finally
            {
                ScanSlot.Release();
            }
        }

        internal static async Task<List<Bookmark>> ReadFramesAsync(
            string filePath, OcrIntegration detector, Func<int, Task> reportProgress)
        {
            if (await Mp4BoxReader.ReadVideoInfoAsync(filePath) is not { Width: > 0, Height: > 0 } video)
                throw new InvalidDataException("Segra couldn't read the recording's video track.");

            var startInfo = new ProcessStartInfo
            {
                FileName = FFmpegService.GetFFmpegPath(),
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true
            };

            string[] arguments =
            [
                "-hide_banner", "-loglevel", "error", "-nostdin", "-noautorotate",
                "-fflags", "+discardcorrupt", "-i", filePath, "-map", "0:v:0",
                "-vf", FormattableString.Invariant($"fps=1000/{detector.PollIntervalMs},scale={video.Width}:{video.Height}"),
                "-c:v", "rawvideo", "-threads:v", "1", "-pix_fmt", "bgra", "-f", "rawvideo", "pipe:1"
            ];
            foreach (var argument in arguments)
                startInfo.ArgumentList.Add(argument);

            using var process = Process.Start(startInfo) ?? throw new IOException("Could not start FFmpeg.");
            var errors = process.StandardError.ReadToEndAsync();
            try
            {
                var bookmarks = new List<Bookmark>();
                var pixels = new byte[checked(video.Width * video.Height * 4)];
                var frame = new OcrFrame(pixels, (uint)video.Width, (uint)video.Height);
                var output = process.StandardOutput.BaseStream;
                long frameIndex = 0;
                int reported = 0;
                while (true)
                {
                    using var readTimeout = new CancellationTokenSource(TimeSpan.FromSeconds(30));
                    int bytesRead = await output.ReadAtLeastAsync(pixels, pixels.Length, false, readTimeout.Token);
                    if (bytesRead == 0)
                        break;
                    if (bytesRead != pixels.Length)
                        throw new InvalidDataException("FFmpeg returned an incomplete video frame.");

                    var time = TimeSpan.FromMilliseconds(frameIndex++ * detector.PollIntervalMs);
                    await detector.ScanFrameAsync(frame, time, bookmarks);
                    if (video.Duration > TimeSpan.Zero)
                    {
                        int percent = (int)Math.Min(99, time.TotalSeconds / video.Duration.TotalSeconds * 100);
                        if (percent > reported)
                        {
                            reported = percent;
                            await reportProgress(percent);
                        }
                    }
                }

                await process.WaitForExitAsync();
                string error = await errors;
                if (process.ExitCode != 0 || frameIndex == 0)
                {
                    Log.Warning("FFmpeg could not decode {Path} for bookmark detection: {Error}", filePath, error);
                    throw new InvalidDataException("Segra couldn't decode video frames from this recording.");
                }
                return bookmarks;
            }
            finally
            {
                if (!process.HasExited)
                {
                    try { process.Kill(); }
                    catch (InvalidOperationException) { }
                    await process.WaitForExitAsync();
                }
            }
        }
    }
}
#endif
