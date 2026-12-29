/** @file Provider-only engine with synthetic credentials and no Kubernetes API. */
import type {ClusterEngine} from './cluster.ts';
const endpoint = 'https://127.0.0.1:65530';
const kubeconfig = `apiVersion: v1
kind: Config
clusters:
- name: fixture
  cluster:
    server: https://127.0.0.1:65530
    certificate-authority-data: dGVzdA==
users:
- name: fixture
  user:
    token: fixture
contexts:
- name: fixture
  context:
    cluster: fixture
    user: fixture
current-context: fixture
`;
export const fixtureEngine: ClusterEngine = {
  descriptor: {name: 'fixture', capability: 'kubernetes'},
  async create() {
    return {endpoint, kubeconfig};
  },
  async destroy() {}
};
