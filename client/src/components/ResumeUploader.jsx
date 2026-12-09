import { UploadCloud } from 'lucide-react';
import { useDropzone } from '../hooks/useDropzone.js';
import UploadProgressBar from './UploadProgressBar.jsx';
import { ACTIVE_UPLOAD_STATUSES } from '../utils/uploadWithProgress.js';

const MAX_FILE_SIZE_MB = import.meta.env.PROD ? 4 : 5;

export default function ResumeUploader({ onFile, busy, uploadState, onRetry }) {
  const { drag, handlers, inputRef } = useDropzone(onFile);
  const isUploading = uploadState && ACTIVE_UPLOAD_STATUSES.includes(uploadState.status);

  return (
    <div>
      <div
        className={`dropzone ${drag ? 'drag' : ''}`}
        {...handlers}
        onClick={() => !busy && !isUploading && inputRef.current?.click()}
        role="button"
        tabIndex={0}
        aria-label="Upload resume"
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.docx"
          hidden
          onChange={(e) => {
            if (e.target.files?.[0]) onFile(e.target.files[0]);
            e.target.value = '';
          }}
        />
        <div className="dropzone-icon"><UploadCloud size={26} /></div>
        <p style={{ margin: '0 0 6px' }}><strong>Drag &amp; drop your resume here</strong> or click to browse</p>
        <p className="muted" style={{ margin: 0 }}>PDF or DOCX · max {MAX_FILE_SIZE_MB}MB · text is extracted by the AI service</p>
        {uploadState && uploadState.status !== 'idle' && (
          <UploadProgressBar
            status={uploadState.status}
            stage={uploadState.stage}
            percent={uploadState.percent}
          />
        )}
      </div>
    </div>
  );
}
