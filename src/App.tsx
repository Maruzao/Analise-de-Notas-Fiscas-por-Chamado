import React, { useState, useEffect, useRef } from 'react';
import { 
  FileText, 
  Upload, 
  History, 
  Trash2, 
  Edit2, 
  Download, 
  Mail, 
  CloudSun, 
  Clock, 
  CheckCircle2, 
  AlertCircle,
  FileCode,
  Table as TableIcon,
  Search,
  ChevronRight,
  X,
  Save,
  FileUp,
  FileDown
} from 'lucide-react';
import { GoogleGenAI, Type } from "@google/genai";
import * as XLSX from 'xlsx';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { motion, AnimatePresence } from 'framer-motion';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Types
interface NFRecord {
  id: number;
  file_name: string;
  nf_number: string;
  issuer_name: string;
  issue_date: string;
  total_value: number;
  access_key: string;
  purchase_order: string;
  concat: string;
  status: 'Nova' | 'Duplicada';
}

interface WeatherData {
  temp: number;
  condition: string;
  city: string;
}

// --- Components ---

const ProgressBar = ({ progress }: { progress: number }) => (
  <div className="w-full bg-slate-100 rounded-full h-2.5 mb-6 overflow-hidden border border-slate-200">
    <motion.div 
      className="bg-emerald-600 h-full"
      initial={{ width: 0 }}
      animate={{ width: `${progress}%` }}
      transition={{ duration: 0.3 }}
    />
  </div>
);

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'analysis' | 'history'>('analysis');
  const [files, setFiles] = useState<File[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [records, setRecords] = useState<NFRecord[]>([]);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [weather, setWeather] = useState<WeatherData>({ temp: 24, condition: 'Ensolarado', city: 'São Paulo' });
  const [editingCell, setEditingCell] = useState<{ id: number, field: keyof NFRecord } | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [emailContent, setEmailContent] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    const saved = localStorage.getItem('nf_records');
    if (saved) setRecords(JSON.parse(saved));
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    localStorage.setItem('nf_records', JSON.stringify(records));
  }, [records]);

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result?.toString().split(',')[1] || '');
      reader.onerror = error => reject(error);
    });
  };

  const extractNFData = async (base64: string, mimeType: string) => {
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: {
          parts: [
            { inlineData: { data: base64, mimeType } },
            { text: "Extraia os seguintes dados desta Nota Fiscal: Número da NF, Nome do Emitente, Data de Emissão (YYYY-MM-DD), Valor Total, Chave de Acesso (44 dígitos) e Número do Pedido de compra (se houver). Retorne APENAS um JSON válido." }
          ]
        },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              nf_number: { type: Type.STRING },
              issuer_name: { type: Type.STRING },
              issue_date: { type: Type.STRING },
              total_value: { type: Type.NUMBER },
              access_key: { type: Type.STRING },
              purchase_order: { type: Type.STRING }
            },
            required: ["nf_number", "issuer_name", "issue_date", "total_value", "access_key", "purchase_order"]
          }
        }
      });
      return JSON.parse(response.text);
    } catch (error) {
      console.error("Gemini extraction failed", error);
      return null;
    }
  };

  const processFiles = async () => {
    if (files.length === 0) return;
    setIsProcessing(true);
    setProgress(0);

    try {
      const total = files.length;
      for (let i = 0; i < total; i++) {
        const file = files[i];
        const base64 = await fileToBase64(file);
        const result = await extractNFData(base64, file.type);
        
        if (result) {
          const isDuplicate = records.some(r => r.nf_number === result.nf_number && r.issuer_name === result.issuer_name);
          const firstWordIssuer = result.issuer_name.split(' ')[0] || '';
          const newRecord: NFRecord = {
            id: Date.now() + Math.random(),
            file_name: file.name,
            ...result,
            concat: `${result.nf_number}_${firstWordIssuer}_${result.purchase_order || 'S-PEDIDO'}_${result.total_value.toFixed(2)}`,
            status: isDuplicate ? 'Duplicada' : 'Nova'
          };
          setRecords(prev => [newRecord, ...prev]);
        }
        setProgress(Math.round(((i + 1) / total) * 100));
      }
      setFiles([]);
      setTimeout(() => {
        setActiveTab('history');
        setProgress(0);
      }, 800);
    } catch (error) {
      console.error("Processing error", error);
    } finally {
      setIsProcessing(false);
    }
  };

  const deleteRecord = (id: number) => {
    if (!confirm("Deseja realmente excluir este registro?")) return;
    setRecords(prev => prev.filter(r => r.id !== id));
  };

  const handleInlineEdit = (id: number, field: keyof NFRecord, value: any) => {
    setRecords(prev => prev.map(r => {
      if (r.id === id) {
        const updated = { ...r, [field]: value };
        // Auto-update concat if relevant fields change
        if (['nf_number', 'issuer_name', 'purchase_order', 'total_value'].includes(field)) {
          const firstWord = updated.issuer_name.split(' ')[0] || '';
          updated.concat = `${updated.nf_number}_${firstWord}_${updated.purchase_order || 'S-PEDIDO'}_${Number(updated.total_value).toFixed(2)}`;
        }
        return updated;
      }
      return r;
    }));
  };

  const regenerateConcat = (id: number) => {
    setRecords(prev => prev.map(r => {
      if (r.id === id) {
        const firstWord = r.issuer_name.split(' ')[0] || '';
        return {
          ...r,
          concat: `${r.nf_number}_${firstWord}_${r.purchase_order || 'S-PEDIDO'}_${Number(r.total_value).toFixed(2)}`
        };
      }
      return r;
    }));
  };

  const exportToExcel = () => {
    const dataToExport = records.map(r => ({
      'Status': r.status,
      'Número NF': r.nf_number,
      'Emitente': r.issuer_name,
      'Data Emissão': r.issue_date,
      'Valor Total': r.total_value,
      'Chave de Acesso': r.access_key,
      'Pedido de Compra': r.purchase_order,
      'Concat (Nome Arquivo)': r.concat,
      'Arquivo Original': r.file_name
    }));

    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Relatório NF");
    XLSX.writeFile(wb, `Analise_NF_${format(new Date(), 'yyyyMMdd_HHmm')}.xlsx`);
  };

  const handleExportJSON = () => {
    const content = JSON.stringify(records, null, 2);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nf_backup_${format(new Date(), 'yyyyMMdd')}.json`;
    a.click();
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const imported = JSON.parse(event.target?.result as string);
        if (Array.isArray(imported)) {
          setRecords(imported);
          alert("Dados importados com sucesso!");
        }
      } catch (err) {
        alert("Erro ao importar arquivo.");
      }
    };
    reader.readAsText(file);
  };

  const sendEmail = () => {
    if (records.length === 0) {
      alert("Nenhum registro para exportar.");
      return;
    }
    const groupedBySupplier = records.reduce((acc: any, record) => {
      const supplier = record.issuer_name;
      if (!acc[supplier]) acc[supplier] = [];
      acc[supplier].push(record);
      return acc;
    }, {});

    const today = format(new Date(), 'dd/MM/yyyy');
    
    // Generate HTML for copying to Excel/Email
    let htmlContent = `
      <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color: #1e293b; width: 900px; margin: 0 auto; background-color: #ffffff;">
        <h2 style="text-align: center; margin: 0 0 20px 0; font-size: 20px; font-weight: bold; color: #0f172a; text-transform: uppercase; border-bottom: 2px solid #e2e8f0; padding-bottom: 10px;">RELATÓRIO DE NOTAS FISCAIS</h2>
        
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 25px; background-color: #f8fafc; border: 1px solid #e2e8f0;">
          <tr>
            <td style="padding: 12px 15px; border-bottom: 1px solid #e2e8f0; width: 120px; font-weight: bold; color: #475569;">Formato:</td>
            <td style="padding: 12px 15px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">Via abertura de Chamado</td>
          </tr>
          <tr>
            <td style="padding: 12px 15px; border-bottom: 1px solid #e2e8f0; font-weight: bold; color: #475569;">Controle:</td>
            <td style="padding: 12px 15px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">Portaria de Entrada Fiscal</td>
          </tr>
          <tr>
            <td style="padding: 12px 15px; border-bottom: 1px solid #e2e8f0; font-weight: bold; color: #475569;">Data:</td>
            <td style="padding: 12px 15px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${today}</td>
          </tr>
          <tr>
            <td style="padding: 12px 15px; font-weight: bold; color: #475569;">Chamado:</td>
            <td style="padding: 12px 15px; color: #1e293b;"></td>
          </tr>
        </table>
    `;

    Object.entries(groupedBySupplier).forEach(([supplier, supplierRecords]: [string, any]) => {
      const totalSupplier = supplierRecords.reduce((sum: number, r: any) => sum + r.total_value, 0);
      
      htmlContent += `
        <div style="margin-top: 30px; margin-bottom: 10px;">
          <h3 style="font-size: 16px; font-weight: bold; color: #0f172a; text-transform: uppercase; margin: 0; padding: 5px 0;">${supplier}</h3>
        </div>
        <table border="1" style="border-collapse: collapse; width: 900px; table-layout: fixed; margin-bottom: 10px; font-size: 12px; border: 1px solid #cbd5e1;">
          <thead>
            <tr style="background-color: #f1f5f9; color: #475569; height: 40px;">
              <th style="width: 80px; padding: 5px; text-align: center; border: 1px solid #cbd5e1; font-weight: bold;">Número NF</th>
              <th style="width: 180px; padding: 5px; text-align: left; border: 1px solid #cbd5e1; font-weight: bold;">Emitente</th>
              <th style="width: 90px; padding: 5px; text-align: center; border: 1px solid #cbd5e1; font-weight: bold;">Data Emissão</th>
              <th style="width: 110px; padding: 5px; text-align: right; border: 1px solid #cbd5e1; font-weight: bold;">Valor Total</th>
              <th style="width: 110px; padding: 5px; text-align: center; border: 1px solid #cbd5e1; font-weight: bold;">Pedido</th>
              <th style="width: 330px; padding: 5px; text-align: left; border: 1px solid #cbd5e1; font-weight: bold;">Chave de Acesso</th>
            </tr>
          </thead>
          <tbody>
      `;

      supplierRecords.forEach((r: any) => {
        htmlContent += `
          <tr style="height: 35px; background-color: #ffffff;">
            <td style="padding: 5px; border: 1px solid #cbd5e1; text-align: center; white-space: nowrap;">${r.nf_number}</td>
            <td style="padding: 5px; border: 1px solid #cbd5e1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${r.issuer_name}</td>
            <td style="padding: 5px; border: 1px solid #cbd5e1; text-align: center;">${format(new Date(r.issue_date), 'dd/MM/yyyy')}</td>
            <td style="padding: 5px; border: 1px solid #cbd5e1; font-weight: bold; text-align: right; white-space: nowrap;">${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(r.total_value)}</td>
            <td style="padding: 5px; border: 1px solid #cbd5e1; text-align: center; white-space: nowrap;">${r.purchase_order || '-'}</td>
            <td style="padding: 5px; border: 1px solid #cbd5e1; font-family: 'Courier New', Courier, monospace; font-size: 10px; word-break: break-all; line-height: 1.2;">${r.access_key}</td>
          </tr>
        `;
      });

      htmlContent += `
          </tbody>
          <tfoot>
            <tr style="background-color: #f8fafc; font-weight: bold; height: 40px;">
              <td colspan="3" style="padding: 5px 15px; text-align: right; border: 1px solid #cbd5e1; color: #475569;">TOTAL FORNECEDOR:</td>
              <td style="padding: 5px; text-align: right; border: 1px solid #cbd5e1; color: #0369a1; font-size: 13px;">${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(totalSupplier)}</td>
              <td colspan="2" style="border: 1px solid #cbd5e1; background-color: #ffffff;"></td>
            </tr>
          </tfoot>
        </table>
      `;
    });

    htmlContent += `
        <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #e2e8f0;">
          <p style="margin: 0; font-size: 14px; color: #475569;">Fico à disposição para eventuais dúvidas.</p>
          <p style="margin: 5px 0 0 0; font-size: 14px; font-weight: bold; color: #1e293b;">Atenciosamente,</p>
        </div>
      </div>
    `;

    setEmailContent(htmlContent);
    setIsEmailModalOpen(true);
  };

  const filteredRecords = records.filter(r => 
    r.issuer_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    r.nf_number.includes(searchTerm) ||
    r.access_key.includes(searchTerm) ||
    r.purchase_order.toLowerCase().includes(searchTerm.toLowerCase()) ||
    r.concat.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-800 font-sans">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-emerald-700 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-200">
              <FileText className="text-white w-7 h-7" />
            </div>
            <div>
              <h1 className="text-xl font-black text-emerald-800 tracking-tight uppercase">Analise de NF</h1>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Portaria de Entrada Fiscal</p>
            </div>
          </div>

          <div className="flex items-center gap-8">
            <div className="flex items-center gap-3 text-slate-600 bg-slate-50 px-4 py-2 rounded-full border border-slate-100">
              <CloudSun className="w-5 h-5 text-amber-500" />
              <div className="text-sm font-semibold">{weather.temp}°C • {weather.condition}</div>
            </div>
            <div className="flex items-center gap-3 text-slate-600 bg-slate-50 px-4 py-2 rounded-full border border-slate-100">
              <Clock className="w-5 h-5 text-indigo-500" />
              <div className="text-sm font-bold tabular-nums">{format(currentTime, 'HH:mm:ss')}</div>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Navigation Tabs */}
        <div className="flex gap-1 bg-slate-200/50 p-1 rounded-xl w-fit mb-8">
          <button
            onClick={() => setActiveTab('analysis')}
            className={cn(
              "px-6 py-2.5 rounded-lg text-sm font-bold transition-all duration-200 flex items-center gap-2",
              activeTab === 'analysis' ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
            )}
          >
            <Upload className="w-4 h-4" /> Nova Análise
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={cn(
              "px-6 py-2.5 rounded-lg text-sm font-bold transition-all duration-200 flex items-center gap-2",
              activeTab === 'history' ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
            )}
          >
            <History className="w-4 h-4" /> Histórico & Banco
          </button>
        </div>

        <AnimatePresence mode="wait">
          {activeTab === 'analysis' ? (
            <motion.div key="analysis" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2 space-y-6">
                {isProcessing && <ProgressBar progress={progress} />}
                <div 
                  className={cn(
                    "bg-white border-2 border-dashed border-slate-200 rounded-3xl p-12 flex flex-col items-center justify-center transition-all duration-300",
                    files.length > 0 ? "border-emerald-400 bg-emerald-50/30" : "hover:border-emerald-300 hover:bg-slate-50"
                  )}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    setFiles(Array.from(e.dataTransfer.files).slice(0, 10));
                  }}
                >
                  <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mb-6">
                    <Upload className="w-10 h-10 text-emerald-600" />
                  </div>
                  <h3 className="text-xl font-bold text-slate-900 mb-2">Arraste seus arquivos aqui</h3>
                  <p className="text-slate-500 mb-8 text-center max-w-sm">Suporta PDF e Imagens. Máximo de 10 arquivos por vez.</p>
                  <button onClick={() => fileInputRef.current?.click()} className="bg-emerald-700 text-white px-8 py-3 rounded-xl font-bold hover:bg-emerald-800 transition-colors shadow-lg shadow-emerald-200">Selecionar Arquivos</button>
                  <input type="file" ref={fileInputRef} multiple className="hidden" onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 10))} accept=".pdf,image/*" />
                </div>

                {files.length > 0 && (
                  <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
                    <div className="flex items-center justify-between mb-6">
                      <h4 className="font-bold text-slate-900 flex items-center gap-2">Arquivos Selecionados <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md text-xs">{files.length}</span></h4>
                      <button onClick={() => setFiles([])} className="text-sm text-rose-600 font-bold hover:underline">Limpar Tudo</button>
                    </div>
                    <div className="space-y-3">
                      {files.map((file, idx) => (
                        <div key={idx} className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-white rounded-lg flex items-center justify-center border border-slate-200"><FileText className="w-5 h-5 text-slate-400" /></div>
                            <div><p className="text-sm font-bold text-slate-900 truncate max-w-[200px]">{file.name}</p></div>
                          </div>
                          <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                        </div>
                      ))}
                    </div>
                    <button onClick={processFiles} disabled={isProcessing} className="w-full mt-6 bg-emerald-700 text-white py-4 rounded-xl font-bold hover:bg-emerald-800 transition-all disabled:opacity-50 flex items-center justify-center gap-3 shadow-lg shadow-emerald-100">
                      {isProcessing ? <><div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Processando {progress}%</> : <><ChevronRight className="w-5 h-5" /> Iniciar Análise</>}
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-6">
                <div className="bg-emerald-800 rounded-3xl p-8 text-white shadow-xl shadow-emerald-200 relative overflow-hidden">
                  <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 rounded-full -mr-16 -mt-16 blur-2xl" />
                  <h4 className="text-sm font-black mb-6 uppercase tracking-[0.2em] text-emerald-200">Resumo Executivo</h4>
                  <div className="space-y-6">
                    <div className="flex justify-between items-end border-b border-white/10 pb-4">
                      <span className="text-emerald-100 text-xs font-bold uppercase">Total Processado</span>
                      <span className="text-4xl font-black leading-none">{records.length}</span>
                    </div>
                    <div className="flex justify-between items-end border-b border-white/10 pb-4">
                      <span className="text-emerald-100 text-xs font-bold uppercase">Novas Notas</span>
                      <span className="text-4xl font-black leading-none">{records.filter(r => r.status === 'Nova').length}</span>
                    </div>
                    <div className="flex justify-between items-end">
                      <span className="text-emerald-100 text-xs font-bold uppercase">Duplicatas</span>
                      <span className="text-4xl font-black leading-none text-amber-400">{records.filter(r => r.status === 'Duplicada').length}</span>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div key="history" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col md:flex-row items-center justify-between gap-4 shadow-sm">
                <div className="relative w-full md:w-96">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input type="text" placeholder="Buscar..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500/20" />
                </div>
                <div className="flex items-center gap-3 w-full md:w-auto">
                  <button onClick={exportToExcel} className="flex-1 md:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-emerald-50 text-emerald-700 rounded-xl text-sm font-bold border border-emerald-100 hover:bg-emerald-100 transition-colors"><TableIcon className="w-4 h-4" /> Excel</button>
                  <button onClick={handleExportJSON} className="flex-1 md:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-emerald-50 text-emerald-700 rounded-xl text-sm font-bold border border-emerald-100 hover:bg-emerald-100 transition-colors"><FileDown className="w-4 h-4" /> Exportar</button>
                  <button onClick={() => importInputRef.current?.click()} className="flex-1 md:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-slate-100 text-slate-700 rounded-xl text-sm font-bold border border-slate-200 hover:bg-slate-200 transition-colors"><FileUp className="w-4 h-4" /> Importar</button>
                  <input type="file" ref={importInputRef} className="hidden" onChange={handleImportJSON} accept=".json" />
                  <button onClick={sendEmail} className="flex-1 md:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 transition-colors"><Mail className="w-4 h-4" /> E-mail</button>
                </div>
              </div>

              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-100/80 border-b border-slate-200">
                        <th className="px-6 py-4 text-[10px] font-black text-emerald-900 uppercase tracking-widest">Status</th>
                        <th className="px-6 py-4 text-[10px] font-black text-emerald-900 uppercase tracking-widest">Número NF</th>
                        <th className="px-6 py-4 text-[10px] font-black text-emerald-900 uppercase tracking-widest">Emitente</th>
                        <th className="px-6 py-4 text-[10px] font-black text-emerald-900 uppercase tracking-widest">Data Emissão</th>
                        <th className="px-6 py-4 text-[10px] font-black text-emerald-900 uppercase tracking-widest">Valor Total</th>
                        <th className="px-6 py-4 text-[10px] font-black text-emerald-900 uppercase tracking-widest">Pedido de Compra</th>
                        <th className="px-6 py-4 text-[10px] font-black text-emerald-900 uppercase tracking-widest">Concat (Nome)</th>
                        <th className="px-6 py-4 text-[10px] font-black text-emerald-900 uppercase tracking-widest">Chave de Acesso</th>
                        <th className="px-6 py-4 text-[10px] font-black text-emerald-900 uppercase tracking-widest text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRecords.map((record) => (
                        <tr key={record.id} className="hover:bg-slate-50/50 transition-colors group">
                          <td className="px-6 py-4">
                            <span className={cn("px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-tighter", record.status === 'Nova' ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700")}>{record.status}</span>
                          </td>
                          <EditableCell record={record} field="nf_number" editingCell={editingCell} setEditingCell={setEditingCell} handleInlineEdit={handleInlineEdit} />
                          <EditableCell record={record} field="issuer_name" editingCell={editingCell} setEditingCell={setEditingCell} handleInlineEdit={handleInlineEdit} />
                          <EditableCell record={record} field="issue_date" editingCell={editingCell} setEditingCell={setEditingCell} handleInlineEdit={handleInlineEdit} type="date" />
                          <EditableCell record={record} field="total_value" editingCell={editingCell} setEditingCell={setEditingCell} handleInlineEdit={handleInlineEdit} type="number" />
                          <EditableCell record={record} field="purchase_order" editingCell={editingCell} setEditingCell={setEditingCell} handleInlineEdit={handleInlineEdit} className="font-semibold text-emerald-700" />
          <EditableCell record={record} field="concat" editingCell={editingCell} setEditingCell={setEditingCell} handleInlineEdit={handleInlineEdit} className="font-medium text-emerald-600 italic" />
                          <EditableCell record={record} field="access_key" editingCell={editingCell} setEditingCell={setEditingCell} handleInlineEdit={handleInlineEdit} className="font-mono text-[10px] text-slate-400" />
                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-all">
                              <button 
                                onClick={() => regenerateConcat(record.id)} 
                                title="Regerar Nome Arquivo"
                                className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-lg"
                              >
                                <Save className="w-4 h-4" />
                              </button>
                              <button 
                                onClick={() => deleteRecord(record.id)} 
                                title="Excluir"
                                className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Email Modal */}
      <AnimatePresence>
        {isEmailModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsEmailModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative bg-white w-[95vw] max-w-6xl max-h-[90vh] rounded-3xl shadow-2xl overflow-hidden flex flex-col"
            >
              <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-emerald-700 rounded-xl flex items-center justify-center">
                    <Mail className="text-white w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900">Preparar E-mail</h3>
                    <p className="text-xs text-slate-500">Copie a tabela abaixo para o seu chamado ou Excel</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsEmailModalOpen(false)}
                  className="p-2 hover:bg-slate-200 rounded-full transition-colors"
                >
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>
              
              <div className="p-6 overflow-y-auto flex-1 bg-slate-50/50">
                <div 
                  className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm min-w-fit mx-auto"
                  dangerouslySetInnerHTML={{ __html: emailContent }}
                />
              </div>

              <div className="p-6 bg-white border-t border-slate-100 flex gap-3 shrink-0">
                <button 
                  onClick={() => {
                    const type = "text/html";
                    const blob = new Blob([emailContent], { type });
                    const data = [new ClipboardItem({ [type]: blob })];
                    navigator.clipboard.write(data).then(() => {
                      alert("Tabela copiada em formato Excel!");
                    });
                  }}
                  className="flex-1 bg-emerald-700 text-white py-3 rounded-xl font-bold hover:bg-emerald-800 transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-100"
                >
                  <Save className="w-4 h-4" /> Copiar para Excel
                </button>
                <button 
                  onClick={() => {
                    const subject = encodeURIComponent("Análise de Notas Fiscais - Relatório Executivo");
                    const body = encodeURIComponent(emailContent);
                    window.location.href = `mailto:?subject=${subject}&body=${body}`;
                  }}
                  className="flex-1 bg-white text-slate-900 border border-slate-200 py-3 rounded-xl font-bold hover:bg-slate-50 transition-all flex items-center justify-center gap-2"
                >
                  <Mail className="w-4 h-4" /> Abrir no E-mail
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

const EditableCell = ({ record, field, editingCell, setEditingCell, handleInlineEdit, type = "text", className = "" }: any) => {
  const isEditing = editingCell?.id === record.id && editingCell?.field === field;
  const value = record[field];

  if (isEditing) {
    return (
      <td className="px-6 py-4">
        <input 
          autoFocus
          type={type}
          value={value}
          onChange={(e) => handleInlineEdit(record.id, field, type === 'number' ? parseFloat(e.target.value) : e.target.value)}
          onBlur={() => setEditingCell(null)}
          onKeyDown={(e) => e.key === 'Enter' && setEditingCell(null)}
          className="w-full px-2 py-1 bg-white border border-emerald-300 rounded text-sm focus:ring-2 focus:ring-emerald-500/20 outline-none"
        />
      </td>
    );
  }

  return (
    <td 
      className={cn("px-6 py-4 text-sm cursor-pointer hover:bg-emerald-50/50 transition-colors", className)}
      onDoubleClick={() => setEditingCell({ id: record.id, field })}
    >
      {field === 'total_value' ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value) : value}
    </td>
  );
};

export default App;
