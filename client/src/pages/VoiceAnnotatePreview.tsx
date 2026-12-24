// Dev-only preview so Voice Annotate can be opened without a job card.
import { useMemo, useState } from "react";
import PhotoAnnotator, { type AnnotationShape } from "@/components/PhotoAnnotator";
import { visionOutputToAnnotationShapes } from "@shared/voicePhotoAnnotations";
import { Button } from "@/components/ui/button";

const SAMPLE_PHOTO = "/tree-pruning.jpg";

const SAMPLE_MARKUP = {
  annotations: [
    {
      kind: "arrow",
      label: "Remove limb",
      color: "red",
      x: 160,
      y: 250,
      x2: 340,
      y2: 400,
    },
    {
      kind: "cut",
      label: "Crown lift 2m",
      color: "red",
      points: [60, 560, 280, 590, 540, 555, 820, 575],
    },
    {
      kind: "circle",
      label: "Protect fence",
      color: "yellow",
      x: 500,
      y: 860,
      r: 80,
    },
  ],
};

export default function VoiceAnnotatePreview() {
  const [open, setOpen] = useState(true);
  const annotations = useMemo(
    () => visionOutputToAnnotationShapes(SAMPLE_MARKUP, 1600, 1200) as AnnotationShape[],
    [],
  );

  return (
    <div className="min-h-[100dvh] bg-neutral-950 text-white flex flex-col items-center justify-center gap-4 p-6">
      <h1 className="text-lg font-medium">Voice Annotate preview</h1>
      <p className="text-sm text-neutral-300 text-center max-w-md">
        Sample quoting photo with editable AI-style marks. Open the editor, tap Voice, and speak or type the work.
      </p>
      <Button onClick={() => setOpen(true)} data-testid="button-open-voice-preview">
        Open photo annotator
      </Button>
      <PhotoAnnotator
        open={open}
        onClose={() => setOpen(false)}
        src={SAMPLE_PHOTO}
        initialAnnotations={annotations}
        onSave={async () => {
          setOpen(false);
        }}
      />
    </div>
  );
}
