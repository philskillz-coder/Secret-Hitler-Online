import portraits, { portraitsAltText } from "../assets";

const ALL_PORTRAITS = Array.from({ length: 20 }, (_, i) => `p${i + 1}`);

interface PortraitModalProps {
  currentUser: string;
  icons: Record<string, string>;
  onSelect: (iconId: string) => void;
  onClose: () => void;
}

export function PortraitModal({
  currentUser,
  icons,
  onSelect,
  onClose,
}: PortraitModalProps) {
  const myIcon = icons[currentUser];
  const takenByOthers = new Set(
    Object.entries(icons)
      .filter(([user]) => user !== currentUser)
      .map(([, icon]) => icon)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-2xl rounded-xl border border-stone-600 bg-[#26201b] p-6 shadow-2xl">
        <h2 className="mb-1 text-center text-3xl text-white">
          CHOOSE YOUR PORTRAIT
        </h2>
        <p className="mb-4 text-center text-sm text-stone-300">
          Pick an avatar to represent you at the table.
        </p>

        <div className="grid grid-cols-4 gap-3 sm:grid-cols-5">
          {ALL_PORTRAITS.map((id) => {
            const isSelected = myIcon === id;
            const isTaken = takenByOthers.has(id);
            return (
              <button
                key={id}
                type="button"
                disabled={isTaken}
                onClick={() => onSelect(id)}
                title={portraitsAltText[id] ?? id}
                className={`group relative flex items-center justify-center rounded-lg border-2 p-2 transition ${
                  isSelected
                    ? "border-sh-orange bg-sh-orange/20 ring-2 ring-sh-orange"
                    : isTaken
                      ? "cursor-not-allowed border-stone-700 bg-stone-900/50 opacity-35"
                      : "cursor-pointer border-stone-600 bg-stone-800 hover:border-amber-400"
                }`}
              >
                <img
                  src={portraits[id]}
                  alt={portraitsAltText[id] ?? id}
                  className="h-16 w-16 object-contain"
                />
              </button>
            );
          })}
        </div>

        <div className="mt-6 flex justify-center">
          <button
            type="button"
            disabled={!myIcon || myIcon === "p_default"}
            onClick={onClose}
            className="sh-btn px-8 py-2 text-xl"
          >
            CONFIRM
          </button>
        </div>
      </div>
    </div>
  );
}
