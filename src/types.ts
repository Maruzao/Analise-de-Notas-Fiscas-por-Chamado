export interface NFData {
  id: string;
  fileName: string;
  filePath: string;
  folderName: string;
  fileHandle: FileSystemFileHandle;
  nfNumber: string;
  supplierName: string;
  date: string;
  value: number;
  accessKey: string;
  status: 'success' | 'error' | 'processing' | 'pending';
  error?: string;
}

export interface FolderState {
  isScanning: boolean;
  files: NFData[];
  totalFiles: number;
  processedFiles: number;
}
