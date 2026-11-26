import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { firebaseConfig } from '@/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isQuotaError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isQuotaError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message || 'Ocorreu um erro inesperado.';
    let parsedMessage = raw;
    let isQuotaError = raw.includes('Quota exceeded');

    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') {
        isQuotaError = parsed.error.includes('Quota exceeded');
        if (parsed.error.includes('Missing or insufficient permissions')) {
          parsedMessage =
            'Você não tem permissão para realizar esta operação ou visualizar estes dados.';
        } else {
          parsedMessage = parsed.error;
        }
      }
    } catch {
      // Plain error message
    }

    return {
      hasError: true,
      errorMessage: parsedMessage,
      isQuotaError,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      const upgradeUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;

      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white rounded-2xl border border-slate-200 shadow-xl p-8 text-center space-y-5">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-bold text-slate-900">
                Ops! Algo interrompeu esta operação
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {this.state.isQuotaError
                  ? 'O limite diário gratuito de operações do Firestore foi atingido. A cota é reiniciada no dia seguinte.'
                  : this.state.errorMessage}
              </p>
              {this.state.isQuotaError && (
                <a
                  href={upgradeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block text-xs font-semibold text-blue-700 hover:underline pt-1"
                >
                  Gerenciar plano do Firestore no Console Firebase
                </a>
              )}
            </div>
            <div className="pt-2 flex justify-center gap-3">
              <Button
                onClick={() => {
                  this.setState({ hasError: false, errorMessage: '', isQuotaError: false });
                  window.location.reload();
                }}
                className="gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                Recarregar Aplicação
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
