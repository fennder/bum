import React from "react";
import { Link, useLocation } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { useSystemSettings } from "@/utils/useSystemSettings";
import { firebaseClient, onOpenLoginModal, subscribeAuth, User } from "@/api/firebaseClient";
import {
  LayoutDashboard,
  Building2,
  Package,
  Briefcase,
  Star,
  MapPin,
  Menu,
  LogOut,
  User as UserIcon,
  Users,
  ShieldCheck,
  Link as LinkIcon,
  LogIn,
  SlidersHorizontal,
  AlertTriangle,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AuthModal } from "@/components/AuthModal";

const navigationItems = [
  {
    title: "Dashboard",
    url: createPageUrl("Dashboard"),
    icon: LayoutDashboard,
  },
  {
    title: "Negócios",
    url: createPageUrl("Businesses"),
    icon: Building2,
  },
  {
    title: "Mapa",
    url: createPageUrl("Map"),
    icon: MapPin,
  },
  {
    title: "Produtos",
    url: createPageUrl("Products"),
    icon: Package,
  },
  {
    title: "Serviços",
    url: createPageUrl("Services"),
    icon: Briefcase,
  },
  {
    title: "Avaliações",
    url: createPageUrl("Reviews"),
    icon: Star,
  },
];

interface LayoutProps {
  children: React.ReactNode;
  currentPageName?: string;
}

export default function Layout({ children }: LayoutProps) {
  const location = useLocation();
  const settings = useSystemSettings();
  const [user, setUser] = React.useState<User | null>(null);
  const [authReady, setAuthReady] = React.useState<boolean>(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = React.useState<boolean>(false);

  React.useEffect(() => {
    const unsubscribe = subscribeAuth((currentUser, ready) => {
      setUser(currentUser);
      setAuthReady(ready);
    });
    onOpenLoginModal(() => {
      setIsAuthModalOpen(true);
    });
    return unsubscribe;
  }, []);

  const handleLogout = async () => {
    await firebaseClient.auth.logout();
  };

  const canManageRelationships =
    (user?.role === "admin" || user?.can_manage_relationships) &&
    (user?.role === "admin" || settings.enable_b2b_relationships);

  return (
    <SidebarProvider>
      <style>{`
        :root {
          --primary: ${settings.primary_color};
          --primary-hover: ${settings.primary_color};
          --accent: ${settings.accent_color};
          --accent-hover: ${settings.accent_color};
          --background: #f8fafc;
          --card: #ffffff;
          --border: #e2e8f0;
        }
        
        .gradient-primary {
          background: linear-gradient(135deg, var(--primary) 0%, #3b82f6 100%);
        }
        
        .gradient-accent {
          background: linear-gradient(135deg, var(--accent) 0%, #fb923c 100%);
        }
      `}</style>

      <div className="min-h-screen flex w-full bg-[--background]">
        <Sidebar className="border-r border-[--border] bg-white">
          <SidebarHeader className="border-b border-[--border] p-5">
            <Link to="/" className="flex items-center gap-3 group">
              <div className="w-10 h-10 gradient-primary rounded-xl flex items-center justify-center shadow-lg shrink-0 group-hover:scale-105 transition-transform">
                <Building2 className="w-6 h-6 text-white" />
              </div>
              <div className="min-w-0">
                <h2 className="font-bold text-lg text-gray-900 group-hover:text-blue-900 transition-colors truncate">
                  {settings.platform_name}
                </h2>
                <p className="text-xs text-gray-500 truncate">
                  {settings.platform_tagline || "Negócios ao seu redor"}
                </p>
              </div>
            </Link>
          </SidebarHeader>

          <SidebarContent className="p-3">
            <SidebarGroup>
              <SidebarGroupLabel className="text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2">
                Menu Principal
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {navigationItems.map((item) => {
                    const isActive = location.pathname === item.url;
                    return (
                      <SidebarMenuItem key={item.title}>
                        <SidebarMenuButton
                          asChild
                          className={`transition-all duration-200 rounded-lg mb-1 ${
                            isActive
                              ? "bg-gradient-to-r from-blue-50 to-blue-100 text-[--primary] font-semibold shadow-sm"
                              : "hover:bg-gray-50 text-gray-700"
                          }`}
                        >
                          <Link
                            to={item.url}
                            className="flex items-center gap-3 px-3 py-2.5"
                          >
                            <item.icon
                              className={`w-5 h-5 ${
                                isActive ? "text-[--primary]" : "text-gray-500"
                              }`}
                            />
                            <span>{item.title}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>

            {user?.role === "admin" && (
              <SidebarGroup className="mt-4">
                <SidebarGroupLabel className="text-xs font-semibold text-orange-600 uppercase tracking-wider px-3 py-2 flex items-center gap-2">
                  <Badge className="bg-[--accent] text-white">Admin</Badge>
                </SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        asChild
                        className={`transition-all duration-200 rounded-lg mb-1 ${
                          location.pathname === createPageUrl("AdminBusinesses")
                            ? "bg-orange-50 text-orange-800 font-semibold"
                            : "hover:bg-orange-50 text-gray-700"
                        }`}
                      >
                        <Link
                          to={createPageUrl("AdminBusinesses")}
                          className="flex items-center gap-3 px-3 py-2.5"
                        >
                          <ShieldCheck className="w-5 h-5 text-orange-600" />
                          <span>Gerenciar Negócios</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                    {canManageRelationships && (
                      <SidebarMenuItem>
                        <SidebarMenuButton
                          asChild
                          className={`transition-all duration-200 rounded-lg mb-1 ${
                            location.pathname ===
                            createPageUrl("BusinessRelationships")
                              ? "bg-orange-50 text-orange-800 font-semibold"
                              : "hover:bg-orange-50 text-gray-700"
                          }`}
                        >
                          <Link
                            to={createPageUrl("BusinessRelationships")}
                            className="flex items-center gap-3 px-3 py-2.5"
                          >
                            <LinkIcon className="w-5 h-5 text-orange-600" />
                            <span>Relacionamentos</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    )}
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        asChild
                        className={`transition-all duration-200 rounded-lg mb-1 ${
                          location.pathname === createPageUrl("UserManagement")
                            ? "bg-orange-50 text-orange-800 font-semibold"
                            : "hover:bg-orange-50 text-gray-700"
                        }`}
                      >
                        <Link
                          to={createPageUrl("UserManagement")}
                          className="flex items-center gap-3 px-3 py-2.5"
                        >
                          <Users className="w-5 h-5 text-orange-600" />
                          <span>Gerenciar Usuários</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        asChild
                        className={`transition-all duration-200 rounded-lg mb-1 ${
                          location.pathname === createPageUrl("SystemSettings")
                            ? "bg-orange-50 text-orange-800 font-semibold"
                            : "hover:bg-orange-50 text-gray-700"
                        }`}
                      >
                        <Link
                          to={createPageUrl("SystemSettings")}
                          className="flex items-center gap-3 px-3 py-2.5"
                        >
                          <SlidersHorizontal className="w-5 h-5 text-orange-600" />
                          <span>Parametrização</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            )}
          </SidebarContent>

          <SidebarFooter className="border-t border-[--border] p-4">
            {user ? (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  {user.profile_photo_url ? (
                    <img
                      src={user.profile_photo_url}
                      alt={user.full_name}
                      className="w-10 h-10 rounded-full object-cover border-2 border-gray-200"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-10 h-10 gradient-accent rounded-full flex items-center justify-center shrink-0">
                      <UserIcon className="w-5 h-5 text-white" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-900 text-sm truncate">
                      {user.full_name}
                    </p>
                    <p className="text-xs text-gray-500 truncate">{user.email}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsAuthModalOpen(true)}
                    className="flex-1 flex items-center justify-center gap-1.5 text-xs text-slate-700 hover:bg-slate-100 py-1 h-8"
                  >
                    <UserIcon className="w-3.5 h-3.5 text-slate-500" />
                    Conta
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleLogout}
                    className="flex items-center justify-center gap-1.5 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors text-xs py-1 h-8 px-2.5"
                    title="Desconectar"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sair
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                onClick={() => setIsAuthModalOpen(true)}
                disabled={!authReady}
                className="w-full gradient-primary text-white hover:opacity-90 transition-opacity gap-2"
              >
                <LogIn className="w-4 h-4" />
                Entrar com Google
              </Button>
            )}
          </SidebarFooter>
        </Sidebar>

        <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <header className="bg-white border-b border-[--border] px-6 py-4 flex items-center justify-between sticky top-0 z-30 shadow-xs">
            <div className="flex items-center gap-4">
              <SidebarTrigger className="hover:bg-gray-100 p-2 rounded-lg transition-colors duration-200 md:hidden">
                <Menu className="w-5 h-5" />
              </SidebarTrigger>
              <div>
                <h1 className="text-xl font-bold text-gray-900">
                  {settings.platform_name}
                </h1>
                <p className="text-sm text-slate-500 hidden sm:block">
                  {settings.platform_tagline}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {user ? (
                <button
                  type="button"
                  onClick={() => setIsAuthModalOpen(true)}
                  className="flex items-center gap-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg px-3.5 py-2 text-sm cursor-pointer transition-colors"
                >
                  <span className="text-slate-500 hidden sm:inline">
                    Conectado como:
                  </span>
                  <span className="font-semibold text-slate-900">
                    {user.full_name.split(" ")[0]}
                  </span>
                  <Badge variant={user.role === "admin" ? "warning" : "secondary"}>
                    {user.role === "admin"
                      ? "Admin"
                      : user.role === "business_owner"
                      ? "Lojista"
                      : "Cliente"}
                  </Badge>
                </button>
              ) : (
                <Button
                  size="sm"
                  onClick={() => setIsAuthModalOpen(true)}
                  disabled={!authReady}
                  className="gap-1.5"
                >
                  <LogIn className="w-4 h-4" />
                  Entrar com Google
                </Button>
              )}
            </div>
          </header>

          {settings.maintenance_mode && (
            <div className="bg-amber-50 border-b border-amber-200 px-6 py-2.5 text-amber-900 text-xs sm:text-sm flex items-center justify-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Modo Manutenção Ativo:</strong> A plataforma está passando por ajustes programados.
                {user?.role === "admin"
                  ? " (Visível apenas como aviso para administradores; ajuste em Parametrização.)"
                  : settings.support_email
                    ? ` Dúvidas: ${settings.support_email}`
                    : ""}
              </span>
            </div>
          )}

          <div className="flex-1 overflow-auto bg-slate-50">{children}</div>
        </main>
      </div>

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onUserChanged={(updatedUser) => setUser(updatedUser)}
      />
    </SidebarProvider>
  );
}
