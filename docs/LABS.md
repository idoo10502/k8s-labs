<div dir="rtl">

# מעבדות Kubernetes מהפלייליסט של TechWorld with Nana

29 מעבדות Hands-On (392 משימות): 14 לפי הפלייליסט, 11 מעבדות המשך (15-25) לפי ה-Roadmap, ו-4 מעבדות סיכום (26-29). לכל משימה יש רמז, פתרון, ובדיקה אוטומטית או שאלה אמריקאית.

## סדר מומלץ

| # | קובץ | נושא | סרטונים | רמה | זמן |
|---|---|---|---|---|---|
| 1 | lab01-minikube-kubectl.yaml | Minikube ופקודות kubectl | 5, 6 | מתחילים | 35 דק' |
| 2 | lab02-yaml-deployment-service.yaml | קובצי YAML, Labels ו-Selectors | 7 | מתחילים | 35 דק' |
| 3 | lab03-mongodb-mongo-express.yaml | אפליקציה מלאה עם Secret ו-ConfigMap | 8 | בינוני | 50 דק' |
| 4 | lab04-services.yaml | ClusterIP, NodePort, Headless, LoadBalancer | 22 | בינוני | 45 דק' |
| 5 | lab05-namespaces.yaml | Namespaces ו-ResourceQuota | 9 | מתחילים | 30 דק' |
| 6 | lab06-ingress.yaml | Ingress ו-TLS | 10 | בינוני | 45 דק' |
| 7 | lab07-volumes-pv-pvc.yaml | PV, PVC ו-StorageClass | 13 | בינוני | 45 דק' |
| 8 | lab08-configmap-secret-volumes.yaml | ConfigMap ו-Secret כ-Volumes | 14 | בינוני | 40 דק' |
| 9 | lab09-multi-container-pods.yaml | Sidecar, emptyDir, Init Container | 12 | בינוני | 40 דק' |
| 10 | lab10-helm.yaml | Helm: install, upgrade, rollback | 11, 19 | בינוני | 45 דק' |
| 11 | lab11-statefulset.yaml | StatefulSet | 16 | מתקדם | 45 דק' |
| 12 | lab12-prometheus-monitoring.yaml | Prometheus Operator ו-Exporter | 17, 21 | מתקדם | 60 דק' |
| 13 | lab13-security.yaml | RBAC, SecurityContext, NetworkPolicy | 23 | מתקדם | 50 דק' |
| 14 | lab14-private-registry.yaml | Registry פרטי ו-imagePullSecrets | 15 | בינוני | 35 דק' |
| 15 | lab15-probes.yaml | Liveness, Readiness, Startup Probes | Roadmap | בינוני | 40 דק' |
| 16 | lab16-scaling-hpa.yaml | Scaling, HPA, PodDisruptionBudget | Benefits of K8s | בינוני | 45 דק' |
| 17 | lab17-deployment-strategies.yaml | Rolling, Rollback, Blue-Green, Canary | Roadmap | בינוני | 50 דק' |
| 18 | lab18-dns-network-policies.yaml | DNS ו-Network Policies לעומק | Security, Networking | מתקדם | 55 דק' |
| 19 | lab19-rbac-serviceaccounts-kubeconfig.yaml | RBAC, Service Accounts, kubeconfig | Security | מתקדם | 60 דק' |
| 20 | lab20-etcd-backup.yaml | גיבוי ושחזור etcd | Architecture | מתקדם | 45 דק' |
| 21 | lab21-operators-crds.yaml | CRDs ו-Operator | Operator | מתקדם | 55 דק' |
| 22 | lab22-prometheus-grafana.yaml | PromQL, Alerts, Grafana | Prometheus 1-3 | מתקדם | 70 דק' |
| 23 | lab23-gitops-argocd.yaml | CI/CD ו-GitOps עם ArgoCD | GitOps, ArgoCD | מתקדם | 60 דק' |
| 24 | lab24-istio-service-mesh.yaml | Istio: Canary, Header Routing, mTLS | Istio 1-2 | מתקדם | 65 דק' |
| 25 | lab25-managed-vs-self-managed.yaml | Managed (EKS/AKS) מול Self-Managed | Managed K8s, EKS | בינוני | 40 דק' |
| 26 | lab26-summary-part2.yaml | סיכום חלק 2: חנות קטנה מאפס | - | בינוני | 50 דק' |
| 27 | lab27-summary-part3.yaml | סיכום חלק 3: API יציב וגמיש | - | בינוני | 50 דק' |
| 28 | lab28-summary-part4.yaml | סיכום חלק 4: לנעול מערכת | - | מתקדם | 55 דק' |
| 29 | lab29-summary-part5.yaml | סיכום חלק 5: מהמחשב לפרודקשן | - | בינוני | 35 דק' |

מעבדות 15-25: קישורים לסרטונים של Nana וסדר לימוד מפורט (סרטון ואז מעבדה) נמצאים ב-[README-advanced.md](README-advanced.md).

סרטונים 1, 2, 3, 4, 18 ו-20 הם תיאוריה. השאלות שלהם משולבות בשלב ה-Inspection של המעבדות.

## דרישות

ההתקנה והגדרות ה-Minikube לכל מעבדה: [README](../README.md).

## איך מריצים מעבדה בלי האתר

1. מריצים את `setup_commands` (באתר זה קורה לבד כשפותחים מעבדה). הן רק יוצרות מה שחסר, ולכן `already exists` זה תקין. הרשימה של מה שצריך להיות קיים נמצאת ב-`required`.
2. עוברים על `tasks` לפי הסדר. אם למשימה יש `pre_task_commands`, מריצים אותם לפני שקוראים את השאלה (זו "הזרקת תקלה").
3. במשימת `action_check` מריצים את `validation_script`. יציאה עם 0 פירושה הצלחה.
4. בסוף מריצים את `cleanup_commands`.

## דברים שלא נבדקו (ניחושים)

- מעבדות 15-25: ראה הפירוט ב-[README-advanced.md](README-advanced.md).

- לא כל המעבדות הורצו מתחילתן ועד סופן על קלאסטר אמיתי. הקבצים נבדקו רק לתקינות מבנה.
- תגיות של Images: `hashicorp/http-echo:1.0`, `mongo-express:1.0.2`, `curlimages/curl:8.10.1`, `nginxinc/nginx-unprivileged:1.25`.
- מעבדה 12: שמות המפתחות ב-values של prometheus-mongodb-exporter (`mongodb.uri`, `serviceMonitor.additionalLabels`) ושמות ה-Services שנוצרים מ-kube-prometheus-stack.
- מעבדה 14: הסרטון משתמש ב-AWS ECR. כאן אין registry פרטי אמיתי, ולכן רוב המשימות בודקות מבנה ואבחון. משימה 11 היא בונוס עם Docker Hub.
- מעבדה 10: Chart ש-`helm create` יוצר, במקום Charts של Bitnami שמשמשים בסרטון 19.

</div>
