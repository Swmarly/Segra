import { useState } from 'react';
import { Crown, Play } from 'lucide-react';
import ContentPage from '../Components/ContentPage';
import { useAppState } from '../Context/AppStateContext';
import { useClipping } from '../Context/ClippingContext';
import { useSettings } from '../Context/SettingsContext';
import ContentCard from '../Components/ContentCard';
import { useAiHighlights } from '../Context/AiHighlightsContext';
import { sendMessageToBackend } from '../Utils/MessageUtils';
import Button from '../Components/Button';
import { useDeleteConfirmation } from '../Hooks/useDeleteConfirmation';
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
  const confirmDelete = useDeleteConfirmation();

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

  const processingIds = new Set(
    Object.values(aiProgress)
      .filter((progress) => progress.status === 'processing')
      .map((progress) => progress.content.id),
  );
  const eligibleSessions = content.filter(
    (item) => item.type === 'Session' && !processingIds.has(item.id),
  );

  const generateOldHighlights = () => {
    if (eligibleSessions.length === 0) return;
    confirmDelete({
      title: 'Generate highlights and delete source sessions?',
      description:
        'Segra will scan the saved full sessions for highlight bookmarks and chapter markers. A full session is permanently deleted after its highlight is created.',
      confirmText: 'Generate & Delete',
      onConfirm: () =>
        sendMessageToBackend('CreateAiClipsForSessions', {
          Ids: eligibleSessions.map((session) => session.id),
        }),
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
                : 'No full sessions available to scan'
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
