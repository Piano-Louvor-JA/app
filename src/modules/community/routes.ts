import type { RouteRecordRaw } from "vue-router";

// D3 (SPEC louvorja-community-copies v1.0.0): cópias da Comunidade REUSAM
// a tela de detalhe da Central (mesma UX), mas vivem em rota da aba Comunidade.

export const communityRoutes: RouteRecordRaw[] = [
	{
		path: "community",
		name: "community",
		component: () => import("./views/CommunityView.vue"),
		meta: {
			navKey: "community",
		},
	},
	{
		path: "community/copies/:collectionId",
		name: "community-copy",
		component: () => import("@modules/albums/views/AlbumCollectionView.vue"),
		meta: {
			navKey: "community",
		},
	},
	{
		// Adendo v1.1.0: view PRÓPRIA das cópias salvas (saiu da lista inline
		// da CommunityView para não poluir a interface).
		path: "community/copies",
		name: "community-copies",
		component: () => import("./views/MyCommunityCopiesView.vue"),
		meta: {
			navKey: "community",
		},
	},
	{
		// Adendo v1.1.0: coletâneas custom PRÓPRIAS reusam a tela de detalhe
		// da Central (mesma UX das cópias, D3), resolvidas sob demanda.
		path: "community/custom/:collectionId",
		name: "community-custom",
		component: () => import("@modules/albums/views/AlbumCollectionView.vue"),
		meta: {
			navKey: "community",
		},
	},
	{
		// Adendo v1.1.0: view PRÓPRIA das coletâneas produzidas pelo usuário
		// (nunca na Central de Mídia; adendo v1.1.0 do SPEC).
		path: "community/my-collections",
		name: "community-my-collections",
		component: () => import("./views/MyCommunityCollectionsView.vue"),
		meta: {
			navKey: "community",
		},
	},
	{
		path: "community/collections/:collectionId",
		name: "community-collection",
		component: () => import("./views/CommunityCollectionView.vue"),
		meta: {
			navKey: "community",
		},
	},
	{
		path: "community/ranking",
		name: "community-ranking",
		component: () => import("./views/RankingView.vue"),
		meta: {
			navKey: "community",
		},
	},
	{
		// Adendo premium/clean (23/11): "Tarefas da semana" saiu do card da
		// CommunityView e ganhou view própria, entrada via botão no header.
		path: "community/tasks",
		name: "community-tasks",
		component: () => import("./views/WeeklyTasksView.vue"),
		meta: {
			navKey: "community",
		},
	},
	{
		// F5 RF-2.x: Painel do GM (uma entrada; abas Reports | Correções).
		// Guard = conforto de UI; a barreira real é o 403 do servidor.
		path: "community/gm",
		name: "community-gm",
		component: () => import("./views/GmPanelView.vue"),
		meta: { navKey: "community", requiresCommunityRole: "gm" },
	},
	{
		// F5 RF-5.x: Governança (admin).
		path: "community/governance",
		name: "community-governance",
		component: () => import("./views/GovernanceView.vue"),
		meta: { navKey: "community", requiresCommunityRole: "admin" },
	},
];
