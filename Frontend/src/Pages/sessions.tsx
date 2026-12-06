import { useState } from 'react';
import { Crown, Play } from 'lucide-react';
import ContentPage from '../Components/ContentPage';
import { useAppState } from '../Context/AppStateContext';
import { useClipping } from '../Context/ClippingContext';
import { useSettings } from '../Context/SettingsContext';
import ContentCard from '../Components/ContentCard';
import { includeInHighlight } from '../Models/types';
import { useAiHighlights } from '../Context/AiHighlightsContext';
import { sendMessageToBackend } from '../Utils/MessageUtils';
import Button from '../Components/Button';
import LiveSessionCard from '../Components/LiveSessionCard';

export default function Sessions() {
  const { isFinishingRecording, recording, content } = useAppState();
  const { showLiveSessionCard, enableAi } = useSettings();
  const { clippingProgress } = useClipping();
  const isMergingSessions = Object.values(clippingProgress).some(
    (p) => p.outputType === 'Session' && p.progress >= 0,
  );

  // Keep the last recording so its card can stay in place while the file is finalized
  const [lastRecording, setLastRecording] = useState(recording);
  if (recording && recording !== lastRecording) setLastRecording(recording);

  const isFinishing = !recording && isFinishingRecording;
  const liveRecording = recording ?? (isFinishing ? lastRecording : null);
  const showLiveCard = showLiveSessionCard && !!liveRecording?.filePath;
  const { aiProgress } = useAiHighlights();

  const showProgress = showLiveCard || isFinishingRecording || isMergingSessions;
  const isSavingRecording = isFinishingRecording && !showLiveCard;

  const progressCardElement = (
    <>
      {showLiveCard && (
        <LiveSessionCard
          key={`live-${liveRecording!.filePath}`}
          recording={liveRecording!}
          isFinishing={isFinishing}
        />
      )}
      {(isSavingRecording || isMergingSessions) && (
        <ContentCard key="recording-progress" type="Session" isLoading />
      )}
    </>
  );

  const processingFileNames = new Set(
    Object.values(aiProgress)
      .filter((progress) => progress.status === 'processing')
      .map((progress) => progress.content.fileName),
  );
  const eligibleSessions = content.filter(
    (item) =>
      item.type === 'Session' &&
      !processingFileNames.has(item.fileName) &&
      item.bookmarks.some((bookmark) => includeInHighlight(bookmark.type)),
  );

  const generateOldHighlights = () => {
    if (eligibleSessions.length === 0) return;
    sendMessageToBackend('CreateAiClipsForSessions', {
      FileNames: eligibleSessions.map((session) => session.fileName),
    });
  };

  return (
    <ContentPage
      contentType="Session"
      sectionId="sessions"
      title="Full Sessions"
      Icon={Play}
      progressItems={showProgress ? { recording: true } : {}}
      isProgressVisible={showProgress}
      progressCardElement={progressCardElement}
      headerActions={
        enableAi ? (
          <Button
            variant="primary"
            size="sm"
            className="no-animation h-8 gap-1"
            disabled={eligibleSessions.length === 0}
            onClick={generateOldHighlights}
            title={
              eligibleSessions.length > 0
                ? `Generate highlights and delete ${eligibleSessions.length} full session${eligibleSessions.length === 1 ? '' : 's'} after successful creation`
                : 'No old sessions with highlight moments'
            }
          >
            <Crown size={16} />
            Generate & Delete
          </Button>
        ) : null
      }
    />
  );
}
