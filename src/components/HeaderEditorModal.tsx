/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Sheet Header Editor Modal (Sheet No, Element Name, Designer, Checker, Date)
 */

import React from 'react';
import { ProjectHeader } from '../types/structural';
import { X, Check } from 'lucide-react';

interface HeaderEditorModalProps {
  isOpen: boolean;
  header: ProjectHeader;
  onSave: (header: ProjectHeader) => void;
  onClose: () => void;
}

export const HeaderEditorModal: React.FC<HeaderEditorModalProps> = ({
  isOpen,
  header,
  onSave,
  onClose,
}) => {
  const [formData, setFormData] = React.useState<ProjectHeader>(header);

  React.useEffect(() => {
    setFormData(header);
  }, [header]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/40 backdrop-blur-xs">
      <div className="w-full max-w-md max-h-[90dvh] flex flex-col bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center shrink-0">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Calculation Sheet Title Block
            </h3>
            <p className="text-[11px] text-slate-500">
              Configure engineering project metadata for the calculation sheets
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-3.5 overflow-y-auto">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Project Name
            </label>
            <input
              type="text"
              value={formData.projectName}
              onChange={(e) => setFormData({ ...formData, projectName: e.target.value })}
              className="w-full text-xs font-mono py-1.5 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Sheet Number
              </label>
              <input
                type="text"
                value={formData.sheetNo}
                onChange={(e) => setFormData({ ...formData, sheetNo: e.target.value })}
                className="w-full text-xs font-mono py-1.5 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Job Reference
              </label>
              <input
                type="text"
                value={formData.jobRef}
                onChange={(e) => setFormData({ ...formData, jobRef: e.target.value })}
                className="w-full text-xs font-mono py-1.5 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Element Label
            </label>
            <input
              type="text"
              value={formData.elementName}
              onChange={(e) => setFormData({ ...formData, elementName: e.target.value })}
              className="w-full text-xs font-mono py-1.5 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Designer Ref
              </label>
              <input
                type="text"
                value={formData.designer}
                onChange={(e) => setFormData({ ...formData, designer: e.target.value })}
                className="w-full text-xs font-mono py-1.5 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Checker Ref
              </label>
              <input
                type="text"
                value={formData.checker}
                onChange={(e) => setFormData({ ...formData, checker: e.target.value })}
                className="w-full text-xs font-mono py-1.5 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Calculation Date
            </label>
            <input
              type="text"
              value={formData.date}
              onChange={(e) => setFormData({ ...formData, date: e.target.value })}
              className="w-full text-xs font-mono py-1.5 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>

          <div className="pt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-800 dark:text-slate-400 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs"
            >
              <Check className="w-3.5 h-3.5" />
              Apply Title Block
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
