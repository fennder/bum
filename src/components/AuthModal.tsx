import React, { useState, useEffect } from "react";
import { firebaseClient, subscribeAuth, User } from "@/api/firebaseClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  X,
  ShieldCheck,
  Briefcase,
  User as UserIcon,
  LogOut,
  Loader2,
  AlertCircle,
} from "lucide-react";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUserChanged: (user: User | null) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onUserChanged,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeAuth((u) => {
      setUser(u);
    });
    return unsubscribe;
  }, []);

  if (!isOpen) return null;

  const handleGoogleLogin = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const signedIn = await firebaseClient.auth.loginWithGoogle();
      onUserChanged(signedIn);
      onClose();
    } catch (err: any) {
      const msg = err?.message || "";
      if (msg.includes("popup-closed-by-user")) {
        setErrorMsg("A janela de login do Google foi fechada antes da conclusão.");
      } else if (msg.includes("popup-blocked")) {
        setErrorMsg("O navegador bloqueou o popup. Permita popups para entrar com o Google.");
      } else {
        setErrorMsg("Não foi possível concluir o login com o Google. Tente novamente.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = async () => {
    setIsLoading(true);
    try {
      await firebaseClient.auth.logout();
      onUserChanged(null);
      onClose();
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              {user ? "Sua Conta BusinessAroundMe" : "Entrar no BusinessAroundMe"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Autenticação segura via Google Firebase
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {user ? (
            <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/40 space-y-4">
              <div className="flex items-center gap-3">
                {user.profile_photo_url ? (
                  <img
                    src={user.profile_photo_url}
                    alt={user.full_name}
                    className="w-12 h-12 rounded-full object-cover border-2 border-white shadow-xs"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center font-bold">
                    {user.role === "admin" ? (
                      <ShieldCheck className="w-6 h-6" />
                    ) : user.role === "business_owner" ? (
                      <Briefcase className="w-6 h-6" />
                    ) : (
                      <UserIcon className="w-6 h-6" />
                    )}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900 text-sm truncate">
                    {user.full_name}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{user.email}</p>
                  <div className="flex items-center gap-2 mt-1.5">
                    <Badge
                      variant={
                        user.role === "admin"
                          ? "warning"
                          : user.role === "business_owner"
                          ? "default"
                          : "secondary"
                      }
                    >
                      {user.role === "admin"
                        ? "Administrador Geral"
                        : user.role === "business_owner"
                        ? "Dono de Negócio"
                        : "Cliente"}
                    </Badge>
                    {user.can_manage_relationships && (
                      <span className="text-[11px] text-slate-500">
                        · Gerencia Parcerias
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isLoading}
                  onClick={handleGoogleLogin}
                  className="flex-1 text-xs"
                >
                  Trocar Conta Google
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isLoading}
                  onClick={handleLogout}
                  className="text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200 text-xs gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sair
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-center">
              <p className="text-sm text-slate-600 leading-relaxed">
                Conecte sua conta Google para cadastrar negócios, publicar avaliações, curtir comentários e solicitar agendamentos com dados salvos na nuvem.
              </p>

              <Button
                type="button"
                disabled={isLoading}
                onClick={handleGoogleLogin}
                className="w-full h-11 bg-white text-slate-800 border border-slate-300 hover:bg-slate-50 shadow-xs font-semibold text-sm gap-3"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                    <span>Conectando ao Google...</span>
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                    <span>Entrar com Google</span>
                  </>
                )}
              </Button>
            </div>
          )}
        </div>

        <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end">
          <Button variant="default" size="sm" onClick={onClose}>
            Fechar
          </Button>
        </div>
      </div>
    </div>
  );
};
