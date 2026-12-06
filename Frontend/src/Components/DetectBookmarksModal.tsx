import { useState } from 'react';
import Button from './Button';

const supportedGames = [
  'Apex Legends',
  'Battlefield 6',
  'Call of Duty: Modern Warfare 4',
  'Deadlock',
  'Grand Theft Auto V',
  'Overwatch',
  'Rocket League',
  'THE FINALS',
  'VALORANT',
  'WARDOGS',
];

interface DetectBookmarksModalProps {
  sessionGame: string;
  onScan: (game?: string) => void;
  onClose: () => void;
}

export default function DetectBookmarksModal({
  sessionGame,
  onScan,
  onClose,
}: DetectBookmarksModalProps) {
  const [game, setGame] = useState('');

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onScan(game || undefined);
      }}
    >
      <h2 className="text-xl font-bold">Detect Bookmarks</h2>
      <label className="mt-4 flex flex-col gap-2">
        Game detector
        <select
          className="select select-bordered w-full"
          value={game}
          onChange={(event) => setGame(event.target.value)}
        >
          <option value="">Use session game ({sessionGame || 'Unknown'})</option>
          {supportedGames.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <p className="mt-3 text-sm opacity-75">
        Segra scans the saved footage for gameplay events and adds the detected bookmarks to this
        session.
      </p>
      <div className="modal-action">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary">
          Scan recording
        </Button>
      </div>
    </form>
  );
}
