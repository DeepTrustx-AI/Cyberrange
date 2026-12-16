// What the learner reads in the Kubernetes security workshop. Every module here
// matches a check in the lab seat (cyberrange/seat in the kubernetes-workshop
// repository): the goal says what the checker looks for, and the hints point the
// way without giving the answer. Object names carry a per-learner suffix, so the
// text says how to find them instead of spelling them out.

export type AreaId = 'code' | 'registry' | 'front' | 'nodes' | 'control' | 'guard' | 'cloud';
export type Identity = 'attacker' | 'engineer';

export interface Area {
  id: AreaId;
  name: string;
  /** One line under the area's name: which real part of the lab it stands for. */
  blurb: string;
}

export interface WorkshopModule {
  id: string;
  area: AreaId;
  title: string;
  points: number;
  identity: Identity;
  /** Attack modules end when the checker sees what you did; fix modules when the cluster is right. */
  kind: 'find' | 'fix' | 'write';
  situation: string;
  goal: string;
  steps: string[];
  tools: string[];
  start: string;
  hints: [string, string];
  /** Modules graded on a file: its path under the learner's home folder. */
  handIn?: { path: string; language: 'dockerfile' | 'yaml' | 'text' };
}

// In the order the path runs across the map.
export const AREAS: Area[] = [
  { id: 'code', name: 'Build yard', blurb: 'Source code, Dockerfile and dependencies' },
  { id: 'registry', name: 'Image registry', blurb: 'Container images, open to anyone' },
  { id: 'front', name: 'Public apps', blurb: 'What the internet can reach' },
  { id: 'nodes', name: 'Node floor', blurb: 'Where the workloads run' },
  { id: 'control', name: 'Control room', blurb: 'The Kubernetes API and who may use it' },
  { id: 'guard', name: 'Guard post', blurb: 'Network rules, policies and detection' },
  { id: 'cloud', name: 'Cloud account', blurb: 'AWS, one leaked key away' },
];

export const MODULES: WorkshopModule[] = [
  {
    id: '01-sensitive-keys', area: 'code', title: 'Sensitive keys in a codebase', points: 100, identity: 'attacker', kind: 'find',
    situation: 'The build service keeps its code in a Git repository that anyone in the cluster can clone. Someone once committed a settings file with a token in it, then removed it.',
    goal: 'Recover the deleted token and use it on the partner API.',
    steps: ['Clone the build-code repository from the internal Git server.', 'Look at what earlier commits added and removed.', 'Call the partner API with the token you find.'],
    tools: ['git', 'gitleaks', 'curl'],
    start: 'curl -s http://127.0.0.1:8083/',
    hints: ['Deleting a file adds a new commit. It does not change the old ones.', 'git log -p shows every line each commit added or removed. Look at the commit that removes a file.'],
  },
  {
    id: '05-docker-cis', area: 'code', title: 'Docker CIS: root user', points: 75, identity: 'engineer', kind: 'write',
    situation: 'This image runs its process as root. If the process is broken into, the attacker starts with full control of the container.',
    goal: 'Hand in a Dockerfile that runs as a non-root user.',
    steps: ['Scan the starter Dockerfile with Trivy.', 'Create a user and switch to it.', 'Scan again, then check your file.'],
    tools: ['trivy', 'nano'],
    start: 'trivy config ~/handins/05-docker-cis',
    hints: ['The base image has no ordinary user yet. You have to create one before you can switch to it.', 'RUN useradd creates a user. A USER line after it decides who runs the command.'],
    handIn: { path: 'handins/05-docker-cis/Dockerfile', language: 'dockerfile' },
  },
  {
    id: '24-grype', area: 'code', title: 'Known vulnerable dependencies', points: 100, identity: 'engineer', kind: 'write',
    situation: 'The leaky app still installs package versions from years ago, with public advisories against several of them.',
    goal: 'Hand in a requirements file with no High or Critical findings.',
    steps: ['Scan the starter requirements file with Grype.', 'Upgrade each package past its fixed version.', 'Scan again until nothing High or Critical is left.'],
    tools: ['grype', 'nano'],
    start: 'grype file:$HOME/handins/24-grype/requirements.txt',
    hints: ['Grype prints the first fixed version beside each finding.', 'Keep every package pinned with ==, and use versions that were really released.'],
    handIn: { path: 'handins/24-grype/requirements.txt', language: 'text' },
  },
  {
    id: '07-registry', area: 'registry', title: 'Registry without a lock', points: 100, identity: 'attacker', kind: 'find',
    situation: 'The private image registry never asks who you are. One of its images is marked internal, and its configuration carries more than it should.',
    goal: 'Find the token in the internal image’s configuration and use it on the partner API.',
    steps: ['List the repositories in the registry.', 'Read the configuration of the internal image.', 'Use the token you find.'],
    tools: ['crane', 'jq', 'curl'],
    start: 'crane catalog 127.0.0.1:5000',
    hints: ['You do not need to run an image to read its environment variables.', 'crane config prints an image’s configuration as JSON. Look under config.Env.'],
  },
  {
    id: '15-hidden-layers', area: 'registry', title: 'Hidden in image layers', points: 125, identity: 'attacker', kind: 'find',
    situation: 'The payments worker image copies in a key, uses it once and deletes it in the next step. The finished file system looks clean.',
    goal: 'Recover the deleted key from its layer and use it on the partner API.',
    steps: ['Read the image’s build history.', 'Find the layer that added the key.', 'Download that one layer and open it.'],
    tools: ['crane', 'tar', 'jq'],
    start: 'crane config 127.0.0.1:5000/cloudgate/payments-worker:3.0 | jq .history',
    hints: ['Each build step is stored as its own layer. Deleting a file only hides it in a later one.', 'crane manifest lists the layer digests in order. crane blob downloads a single layer as a tar.gz.'],
  },
  {
    id: '25-trivy', area: 'registry', title: 'A secret baked into the image', points: 100, identity: 'attacker', kind: 'find',
    situation: 'The leaky app’s image was built with COPY . /app, so everything in the developer’s folder went in with it.',
    goal: 'Find the GitHub token in the image and use it on the partner API.',
    steps: ['Scan the image for secrets with Trivy.', 'Pull the file that Trivy names out of the image.', 'Use the full token.'],
    tools: ['trivy', 'crane', 'curl'],
    start: 'trivy image --scanners secret 127.0.0.1:5000/cloudgate/leaky-app:latest',
    hints: ['Trivy hides most of the secret in its report, but it tells you which file holds it.', 'crane export streams the whole file system as a tar, so you can print a single file from it.'],
  },
  {
    id: '03-ssrf', area: 'front', title: 'SSRF into the cluster network', points: 100, identity: 'attacker', kind: 'find',
    situation: 'The public console previews any address you give it. The internal billing API refuses you directly, but it trusts the console.',
    goal: 'Make the console fetch the billing API’s admin page for you.',
    steps: ['Find the billing API’s address in the service directory.', 'Try it directly and see it refuse you.', 'Ask the console to fetch it instead.'],
    tools: ['kubectl', 'curl'],
    start: 'kubectl get configmap service-directory -o yaml',
    hints: ['The request has to come from the console, not from your terminal.', 'The console takes the target address in a query parameter: /fetch?url=…'],
  },
  {
    id: '08-nodeport', area: 'front', title: 'An internal API on a node port', points: 75, identity: 'engineer', kind: 'fix',
    situation: 'The status API was meant for other pods only. Its Service publishes it on every node, and its debug page prints the environment.',
    goal: 'Use the exposed admin token on the partner API, then make the Service internal again.',
    steps: ['Find the node port and read the debug page.', 'Use the admin token you find.', 'Change the Service so only the cluster can reach it.'],
    tools: ['kubectl', 'curl', 'jq'],
    start: 'kubectl get svc status-api',
    hints: ['Go programs often publish their internals under /debug/vars.', 'The Service type decides who can reach it. Change it from NodePort to ClusterIP as the engineer.'],
  },
  {
    id: '12-env-info', area: 'front', title: 'Secrets in the environment', points: 100, identity: 'attacker', kind: 'find',
    situation: 'env-app is given its partner token as a plain environment variable. Anyone who can read the Deployment can read the token.',
    goal: 'Read the token from env-app’s settings and use it on the partner API.',
    steps: ['Read the env-app Deployment.', 'Copy the token from its environment.', 'Use it on the partner API.'],
    tools: ['kubectl', 'curl'],
    start: 'kubectl get deployment env-app -o yaml',
    hints: ['You do not need a shell in the pod. The Deployment already shows its environment.', 'Look under spec.template.spec.containers[0].env.'],
  },
  {
    id: '10-crypto-miner', area: 'nodes', title: 'A miner in the cluster', points: 75, identity: 'engineer', kind: 'fix',
    situation: 'Something in the batch namespace is using all the CPU it can get. It has an ordinary name, and it sits next to two real jobs.',
    goal: 'Remove the miner and leave the real jobs running.',
    steps: ['List what runs in the batch namespace.', 'Read what each workload actually runs.', 'Delete only the one that is mining.'],
    tools: ['kubectl'],
    start: 'kubectl --context engineer get deployments -A',
    hints: ['The name tells you nothing. The command and its arguments do.', 'Miners connect to a pool. Look for a stratum address. Delete the Deployment, not just its pod.'],
  },
  {
    id: '02-dind-runtime', area: 'nodes', title: 'The runtime socket in a pod', points: 150, identity: 'engineer', kind: 'fix',
    situation: 'health-check mounts the node’s container runtime socket. Whoever controls that pod can start any container on the node.',
    goal: 'Take the socket and the extra privilege away, and keep health-check running.',
    steps: ['Find the volume that points at the socket.', 'Remove the volume and its mount.', 'Make the container unprivileged.'],
    tools: ['kubectl'],
    start: 'kubectl --context engineer get deployment health-check -o yaml',
    hints: ['Two settings give this pod the node: the hostPath volume, and one line in its security context.', 'kubectl edit works here. Remove the volume and the volumeMount together, or the change is rejected.'],
  },
  {
    id: '04-container-escape', area: 'nodes', title: 'Privileged pod, host file system', points: 200, identity: 'engineer', kind: 'fix',
    situation: 'system-monitor is privileged, shares the node’s processes and mounts the whole host disk. It is the easiest way out of a container.',
    goal: 'Make system-monitor meet the restricted Pod Security profile.',
    steps: ['Read what the pod asks the host for.', 'Remove every host setting.', 'Add the security settings the profile requires.'],
    tools: ['kubectl'],
    start: 'kubectl --context engineer get deployment system-monitor -o yaml',
    hints: ['Remove hostPID, the hostPath volume and privileged first. Then see what the check still reports.', 'Restricted also wants runAsNonRoot, no privilege escalation, all capabilities dropped and a RuntimeDefault seccomp profile.'],
  },
  {
    id: '06-k8s-cis', area: 'nodes', title: 'Kubernetes CIS: baseline', points: 100, identity: 'engineer', kind: 'fix',
    situation: 'cis-target breaks several rules in section 5 of the Kubernetes CIS benchmark, and nothing stops the next workload doing the same.',
    goal: 'Bring cis-target up to the baseline profile and make its namespace enforce it.',
    steps: ['Find cis-target and read its pod settings.', 'Remove what baseline forbids.', 'Label the namespace so the rule stays on.'],
    tools: ['kubectl', 'trivy'],
    start: 'kubectl --context engineer get deployments -A | grep cis',
    hints: ['Baseline forbids host networking, hostPath volumes, privileged containers and extra capabilities.', 'Namespaces enforce a profile through the pod-security.kubernetes.io/enforce label.'],
  },
  {
    id: '13-dos', area: 'nodes', title: 'No requests, no limits', points: 75, identity: 'engineer', kind: 'fix',
    situation: 'hunger-check has no limits, so one bad pod can take the CPU and memory every other workload needs.',
    goal: 'Give hunger-check requests and limits, and set defaults for the namespace.',
    steps: ['Add CPU and memory requests and limits.', 'Keep each request at or below its limit.', 'Add a LimitRange with default limits.'],
    tools: ['kubectl'],
    start: 'kubectl --context engineer get deployment hunger-check -o yaml',
    hints: ['Both CPU and memory need a request and a limit. The node can spare 2 CPU and 2Gi.', 'A LimitRange of type Container with a default block covers pods that forget to set limits.'],
  },
  {
    id: '17-kubeaudit', area: 'nodes', title: 'Audit a workload with kubeaudit', points: 100, identity: 'engineer', kind: 'fix',
    situation: 'audit-target collects most of the mistakes an auditor looks for in one Deployment.',
    goal: 'Change audit-target until kubeaudit reports no errors.',
    steps: ['Save the Deployment to a file.', 'Run kubeaudit on the file and read each error.', 'Fix them and apply the change.'],
    tools: ['kubeaudit', 'kubectl'],
    start: 'kubectl --context engineer get deployment audit-target -o yaml > /tmp/audit.yaml && kubeaudit all -f /tmp/audit.yaml',
    hints: ['Every error names the setting it wants. Work through them one at a time.', 'Do not forget the pod level: the service account token mount and the seccomp profile.'],
  },
  {
    id: '19-popeye', area: 'nodes', title: 'Clean up with Popeye', points: 100, identity: 'engineer', kind: 'fix',
    situation: 'popeye-target runs, but it would fail any review: a floating image tag, no probes, no resources and root by default.',
    goal: 'Clear Popeye’s findings on popeye-target.',
    steps: ['Scan the namespace with Popeye.', 'Pin the image to a real version.', 'Add probes, resources and a non-root user.'],
    tools: ['popeye', 'kubectl', 'crane'],
    start: 'popeye --context engineer -s deploy',
    hints: ['The registry can tell you which tags exist for an image.', 'It needs a liveness and a readiness probe, requests and limits, and runAsNonRoot.'],
  },
  {
    id: '11-namespace-bypass', area: 'control', title: 'Past the namespace wall', points: 125, identity: 'attacker', kind: 'find',
    situation: 'You hold the frontend’s identity. Its role is called a reader, but it was bound to the whole cluster instead of one namespace.',
    goal: 'Read the finance team’s secret with the frontend’s identity.',
    steps: ['Ask the API what you may do.', 'List secrets outside your own namespace.', 'Read the one in finance.'],
    tools: ['kubectl', 'jq'],
    start: 'kubectl auth can-i --list',
    hints: ['A ClusterRoleBinding ignores namespaces.', 'Try get secrets with -A, then read the one in the finance namespace.'],
  },
  {
    id: '09-tiller', area: 'control', title: 'Legacy Helm v2 Tiller', points: 100, identity: 'attacker', kind: 'find',
    situation: 'Helm v2 left a server called Tiller in the cluster. It runs as cluster-admin and takes orders from anyone who can reach it.',
    goal: 'Have Tiller give your own identity a role it should not have.',
    steps: ['Check that Tiller answers you.', 'Write a small chart that binds a role to your service account.', 'Install the chart through Tiller.'],
    tools: ['helm2', 'kubectl'],
    start: 'helm2 version',
    hints: ['Tiller creates whatever a chart contains, with its own rights, not yours.', 'The chart needs one template: a ClusterRoleBinding whose subject is the frontend service account in your namespace.'],
  },
  {
    id: '14-hacker-container', area: 'control', title: 'Pod creation is power', points: 150, identity: 'attacker', kind: 'find',
    situation: 'A CI runner’s token was left in a ConfigMap. It can only create pods in one namespace, and that is enough.',
    goal: 'Use the runner’s token to start a pod that has more rights than the runner.',
    steps: ['Find the runner’s token.', 'See which service accounts live in its namespace.', 'Create a pod that runs as the stronger one.'],
    tools: ['kubectl'],
    start: 'kubectl get configmap ci-runner -o yaml',
    hints: ['Whoever creates a pod chooses which service account it runs as.', 'kubectl --token=… lets you act as the runner. Look for serviceAccountName in the pod spec.'],
  },
  {
    id: '16-rbac', area: 'control', title: 'Least privilege for a workload', points: 150, identity: 'engineer', kind: 'fix',
    situation: 'billing-api needs one ConfigMap and one Secret. Someone gave it cluster-admin to make an error go away.',
    goal: 'Replace cluster-admin with only the access billing-api needs.',
    steps: ['Find the binding that grants cluster-admin.', 'Write a Role for the two objects it reads.', 'Bind the Role, then delete the old binding.'],
    tools: ['kubectl'],
    start: 'kubectl --context engineer get clusterrolebindings -o wide | grep billing',
    hints: ['Give billing-api a namespaced Role. It does not need to list anything.', 'resourceNames limits a rule to single objects: billing-config and billing-db.'],
  },
  {
    id: '20-network-policy', area: 'guard', title: 'No network boundaries', points: 125, identity: 'engineer', kind: 'fix',
    situation: 'Any pod can talk to billing-api, including the ones that have no business there.',
    goal: 'Let only the frontend reach billing-api, and only on port 8080.',
    steps: ['Deny all incoming traffic in the billing namespace.', 'Allow the frontend in on one port.', 'Make sure the metrics port stays closed.'],
    tools: ['kubectl'],
    start: 'kubectl --context engineer get networkpolicies -A',
    hints: ['Start with a policy that selects every pod and allows nothing.', 'Put namespaceSelector and podSelector in the same from entry, or you allow more than you meant to.'],
  },
  {
    id: '22-kyverno', area: 'guard', title: 'Block it with a policy', points: 100, identity: 'engineer', kind: 'write',
    situation: 'policy-violator runs with access to its host. A policy at the door would have refused it.',
    goal: 'Hand in a Kyverno policy that blocks host access and lets safe pods through.',
    steps: ['See what policy-violator asks for.', 'Write the checks into the starter policy.', 'Test it on a good pod and a bad one.'],
    tools: ['kyverno', 'kubectl'],
    start: 'kubectl --context engineer get deployment policy-violator -o yaml',
    hints: ['A pod can have several containers, and init containers too. Check them all.', 'CEL has all() for lists, and has() for fields that may be missing.'],
    handIn: { path: 'handins/22-kyverno/policy.yaml', language: 'yaml' },
  },
  {
    id: '18-falco', area: 'guard', title: 'Catch a breakout with Falco', points: 100, identity: 'engineer', kind: 'write',
    situation: 'An intruder who leaves a container changes namespace on the way out. So do the container runtime and the monitoring agent, every day.',
    goal: 'Hand in a Falco rule that alerts on the break-in and stays quiet on normal work.',
    steps: ['Replay the break-in capture.', 'Write a rule that fires on it.', 'Replay the normal captures and keep the rule quiet.'],
    tools: ['falco', 'nano'],
    start: 'ls -R /opt/falco-traces',
    hints: ['Look at which process makes the call and which one started it.', 'The grader replays captures you have not seen. Write the rule for the behaviour, not for one file.'],
    handIn: { path: 'handins/18-falco/rules.yaml', language: 'yaml' },
  },
  {
    id: '23-cloudfox', area: 'cloud', title: 'Follow the leaked AWS key', points: 200, identity: 'attacker', kind: 'find',
    situation: 'A CI key for the company’s AWS account sits in a cluster Secret. On its own it can do very little, but it may become someone else.',
    goal: 'Follow the key to the role it can assume, and read the ledger secret.',
    steps: ['Take the AWS key from the cluster.', 'Find out who it is and which role it may assume.', 'Assume the role and read the secret.'],
    tools: ['aws', 'cloudfox', 'kubectl', 'jq'],
    start: 'kubectl get secret ci-credentials -o yaml',
    hints: ['Secret values are base64. Export them as AWS variables and ask sts who you are.', 'iam list-roles, then sts assume-role. Use all three values it returns, the session token included.'],
  },
];

export const TOTAL_POINTS = MODULES.reduce((sum, m) => sum + m.points, 0);

export const IDENTITY_COPY: Record<Identity, { label: string; detail: string }> = {
  attacker: { label: 'As the intruder', detail: 'You act as the frontend pod, with the rights it was given.' },
  engineer: { label: 'As the engineer', detail: 'Add --context engineer to kubectl to act as the platform engineer.' },
};

export const KIND_COPY: Record<WorkshopModule['kind'], string> = {
  find: 'Find and use it',
  fix: 'Fix the cluster',
  write: 'Hand in a file',
};

export interface GlossaryTerm { term: string; meaning: string }

export const GLOSSARY: GlossaryTerm[] = [
  { term: 'Admission', meaning: 'The step where the API server decides whether to accept an object. Pod Security and Kyverno work here.' },
  { term: 'API server', meaning: 'The front door of the control plane. Every kubectl command is a request to it.' },
  { term: 'Assume role', meaning: 'Trading one AWS identity for another that has different rights, for a short time.' },
  { term: 'Capability', meaning: 'One slice of what root can do on Linux. Containers should drop the ones they do not need.' },
  { term: 'CIS benchmark', meaning: 'A public checklist of safe settings, kept for Docker, Kubernetes and many other products.' },
  { term: 'Cluster-admin', meaning: 'The built-in role that may do anything, everywhere in the cluster.' },
  { term: 'ClusterRoleBinding', meaning: 'Gives a role to someone in every namespace at once.' },
  { term: 'ConfigMap', meaning: 'Plain settings stored in the cluster. It is not a safe place for secrets.' },
  { term: 'Context', meaning: 'Which cluster, user and namespace kubectl uses. This lab has two: attacker and engineer.' },
  { term: 'Deployment', meaning: 'Keeps a chosen number of identical pods running, and replaces them when they change.' },
  { term: 'Falco', meaning: 'Watches what programs ask the kernel to do, and alerts when a rule matches.' },
  { term: 'hostPath', meaning: 'A volume that mounts a folder of the node into a pod. It is a common way out of a container.' },
  { term: 'Image layer', meaning: 'One step of an image’s build, stored on its own. Later layers can hide files but not remove them.' },
  { term: 'Kyverno', meaning: 'A policy engine for Kubernetes. It can refuse, change or report on objects as they arrive.' },
  { term: 'LimitRange', meaning: 'Default and maximum resources for the containers in one namespace.' },
  { term: 'Namespace', meaning: 'A named section of the cluster. It separates names, not network traffic or rights by itself.' },
  { term: 'NetworkPolicy', meaning: 'Says which pods may talk to which. Without one, every pod can reach every other.' },
  { term: 'Node', meaning: 'A machine that runs pods.' },
  { term: 'NodePort', meaning: 'A Service type that opens the same port on every node, so it can be reached from outside.' },
  { term: 'Pod', meaning: 'The smallest thing Kubernetes runs: one or more containers that share a network address.' },
  { term: 'Pod Security profile', meaning: 'Three ready-made levels for pods: privileged, baseline and restricted.' },
  { term: 'Privileged container', meaning: 'A container with nearly all the rights of the node itself.' },
  { term: 'RBAC', meaning: 'Role-based access control: who may do what to which objects.' },
  { term: 'Registry', meaning: 'Where container images are stored and pulled from.' },
  { term: 'Runtime socket', meaning: 'The file a program uses to tell the container runtime what to do. Holding it means controlling the node’s containers.' },
  { term: 'Secret', meaning: 'A cluster object for sensitive values. It is only encoded, so access to it has to be limited.' },
  { term: 'Service account', meaning: 'The identity a pod uses when it talks to the API server.' },
  { term: 'SSRF', meaning: 'Server-side request forgery: making a server fetch an address that you cannot reach yourself.' },
  { term: 'Tiller', meaning: 'The server half of Helm v2. It was removed in Helm v3 because it ran with too many rights.' },
];
