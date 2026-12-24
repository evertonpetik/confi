import { Progresso, useProgresso } from "@/hooks/useProgresso";
import {
  signIn as authSignIn,
  signOut as authSignOut,
  AuthUser,
  onAuthStateChanged,
} from "@/services/authService";
import {
  getRawCollection,
  getRawDocument,
  setCurrentFazendaId,
  setRawDocument,
} from "@/services/firestoreService";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

export type ModuloId = "iconfi" | "ifarm" | "abastecimento" | "iagri";

export const ALL_MODULOS: ModuloId[] = ["iconfi", "ifarm", "abastecimento", "iagri"];

export type TipoUsuario = "admin" | "gestor" | "cliente" | "tratador";

export const TIPOS_USUARIO: TipoUsuario[] = ["cliente", "gestor", "tratador", "admin"];

export type UsuarioProfile = {
  nome: string;
  email: string;
  tipo: TipoUsuario;
  fazendas: string[];
  modulos: ModuloId[];
  /**
   * Telas liberadas (rotas). Ausente/null/vazio = todas as telas dos módulos.
   * Ignorado para admin. Regras em `constants/telas.ts`.
   */
  telas?: string[] | null;
  /**
   * Telas restritas liberadas (ex.: "boitel"). Não entram em "todas as telas
   * dos módulos": sem a rota aqui, só o admin abre.
   */
  telasRestritas?: string[] | null;
};

export type Fazenda = {
  id: string;
  nome: string;
  /** Tema da fazenda (ver ThemeContext). */
  primaryColor?: string | null;
  logoUrl?: string | null;
};

type AuthContextType = {
  user: AuthUser | null;
  userProfile: UsuarioProfile | null;
  selectedFazendaId: string | null;
  selectedFazendaNome: string | null;
  selectedModulo: ModuloId | null;
  fazendas: Fazenda[];
  loading: boolean;
  /** Progresso do carregamento inicial do perfil (para o spinner de `loading`). */
  progressoCarregamento: Progresso;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  selectFazenda: (id: string, nome: string) => void;
  clearFazenda: () => void;
  selectModulo: (id: ModuloId) => void;
  clearModulo: () => void;
};

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [userProfile, setUserProfile] = useState<UsuarioProfile | null>(null);
  const [selectedFazendaId, setSelectedFazendaId] = useState<string | null>(null);
  const [selectedFazendaNome, setSelectedFazendaNome] = useState<string | null>(null);
  const [selectedModulo, setSelectedModulo] = useState<ModuloId | null>(null);
  const [fazendas, setFazendas] = useState<Fazenda[]>([]);
  const [loading, setLoading] = useState(true);
  const progressoCarregamento = useProgresso();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(async (fbUser) => {
      if (fbUser) {
        setUser(fbUser);
        await loadUserProfile(fbUser.uid, fbUser.email);
      } else {
        setUser(null);
        setUserProfile(null);
        setSelectedFazendaId(null);
        setSelectedFazendaNome(null);
        setSelectedModulo(null);
        setFazendas([]);
        setCurrentFazendaId(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  async function loadUserProfile(uid: string, email: string | null) {
    // Caso comum: perfil + fazendas + AsyncStorage (fazenda id/nome + modulo)
    progressoCarregamento.iniciar(5);
    try {
      const doc = await progressoCarregamento.rastrear(getRawDocument(["usuarios"], uid));
      if (doc.exists !== false && doc.data()) {
        const data = doc.data();
        const profile: UsuarioProfile = {
          nome: data.nome ?? "",
          email: data.email ?? "",
          tipo: data.tipo ?? "cliente",
          fazendas: data.fazendas ?? [],
          modulos: data.modulos ?? [],
          telas: Array.isArray(data.telas) ? data.telas : null,
          telasRestritas: Array.isArray(data.telasRestritas) ? data.telasRestritas : [],
        };
        setUserProfile(profile);
        await loadFazendas(profile);
        await restoreFazenda(profile);
        await restoreModulo();
      } else {
        // Documento nao existe — verificar se e o primeiro usuario (bootstrap admin)
        const usersSnap = await progressoCarregamento.rastrear(getRawCollection("usuarios"));
        if (usersSnap.empty) {
          // Primeiro usuario do sistema: criar como admin
          const adminProfile: UsuarioProfile = {
            nome: email?.split("@")[0] ?? "Admin",
            email: email ?? "",
            tipo: "admin",
            fazendas: [],
            modulos: [],
          };
          await progressoCarregamento.rastrear(setRawDocument(["usuarios"], uid, adminProfile));
          setUserProfile(adminProfile);
          await loadFazendas(adminProfile);
        } else {
          // Usuario existe no Auth mas nao no Firestore — sem acesso
          console.warn("Usuario autenticado sem perfil no Firestore:", uid);
          setUserProfile(null);
        }
      }
    } catch (error) {
      console.error("Erro ao carregar perfil do usuario:", error);
      setUserProfile(null);
    } finally {
      progressoCarregamento.concluir();
    }
  }

  async function loadFazendas(profile: UsuarioProfile) {
    try {
      const snap = await progressoCarregamento.rastrear(getRawCollection("fazendas"));
      const all: Fazenda[] = snap.docs.map((d) => ({
        id: d.id,
        nome: d.data().nome ?? "",
        primaryColor: d.data().primaryColor || null,
        logoUrl: d.data().logoUrl || null,
      }));
      if (profile.tipo === "admin") {
        setFazendas(all.sort((a, b) => a.nome.localeCompare(b.nome)));
      } else {
        const allowed = all
          .filter((f) => profile.fazendas.includes(f.id))
          .sort((a, b) => a.nome.localeCompare(b.nome));
        setFazendas(allowed);
      }
    } catch (error) {
      console.error("Erro ao carregar fazendas:", error);
    }
  }

  async function restoreFazenda(profile: UsuarioProfile) {
    try {
      const savedId = await progressoCarregamento.rastrear(AsyncStorage.getItem("@selectedFazendaId"));
      const savedNome = await progressoCarregamento.rastrear(AsyncStorage.getItem("@selectedFazendaNome"));
      if (savedId) {
        const hasAccess =
          profile.tipo === "admin" || profile.fazendas.includes(savedId);
        if (hasAccess) {
          setSelectedFazendaId(savedId);
          setSelectedFazendaNome(savedNome);
          setCurrentFazendaId(savedId);
        }
      }
    } catch {
      /* ignore */
    }
  }

  async function restoreModulo() {
    try {
      const saved = await progressoCarregamento.rastrear(AsyncStorage.getItem("@selectedModulo"));
      if (saved && ALL_MODULOS.includes(saved as ModuloId)) {
        setSelectedModulo(saved as ModuloId);
      }
    } catch {
      /* ignore */
    }
  }

  const signIn = useCallback(async (email: string, password: string) => {
    await authSignIn(email, password);
  }, []);

  const signOut = useCallback(async () => {
    setCurrentFazendaId(null);
    setSelectedFazendaId(null);
    setSelectedFazendaNome(null);
    setSelectedModulo(null);
    setUserProfile(null);
    setFazendas([]);
    await AsyncStorage.removeItem("@selectedFazendaId");
    await AsyncStorage.removeItem("@selectedFazendaNome");
    await AsyncStorage.removeItem("@selectedModulo");
    await authSignOut();
  }, []);

  const selectFazenda = useCallback((id: string, nome: string) => {
    setSelectedFazendaId(id);
    setSelectedFazendaNome(nome);
    setCurrentFazendaId(id);
    AsyncStorage.setItem("@selectedFazendaId", id);
    AsyncStorage.setItem("@selectedFazendaNome", nome);
  }, []);

  const clearFazenda = useCallback(() => {
    setSelectedFazendaId(null);
    setSelectedFazendaNome(null);
    setSelectedModulo(null);
    setCurrentFazendaId(null);
    AsyncStorage.removeItem("@selectedFazendaId");
    AsyncStorage.removeItem("@selectedFazendaNome");
    AsyncStorage.removeItem("@selectedModulo");
  }, []);

  const selectModulo = useCallback((id: ModuloId) => {
    setSelectedModulo(id);
    AsyncStorage.setItem("@selectedModulo", id);
  }, []);

  const clearModulo = useCallback(() => {
    setSelectedModulo(null);
    AsyncStorage.removeItem("@selectedModulo");
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        selectedFazendaId,
        selectedFazendaNome,
        selectedModulo,
        fazendas,
        loading,
        progressoCarregamento,
        signIn,
        signOut,
        selectFazenda,
        clearFazenda,
        selectModulo,
        clearModulo,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
