<div dir="rtl">

# מעבדות המשך: השלמת הפערים במסלול Kubernetes

11 מעבדות חדשות (lab15 עד lab25) שסוגרות את הנושאים מה-Roadmap שלא כוסו בפלייליסט. הן נטענות באתר המעבדות הקיים בדיוק כמו 1-14.

## סדר לימוד מומלץ

כל שלב: קודם הסרטונים, אחר כך המעבדה. ⏱ = אורך הסרטון.

### שלב 0: התמצאות
| # | מה | קישור | ⏱ |
|---|---|---|---|
| 0 | Kubernetes Roadmap (המקור של המסלול) | https://youtu.be/S8eX0MxfnB4 | 27 |

### שלב א: מסלול מפתח (זמינות ופריסה)
| # | סרטון / מעבדה | קישור | ⏱ |
|---|---|---|---|
| 1 | Benefits of Kubernetes (Scalability, HA) | https://youtu.be/g8Sf-6EsgZM | 9 |
| 2 | **Lab 15: Probes** | lab15-probes.yaml | 40 |
| 3 | **Lab 16: Scaling, HPA, PDB** | lab16-scaling-hpa.yaml | 45 |
| 4 | **Lab 17: Rolling, Rollback, Blue-Green, Canary** | lab17-deployment-strategies.yaml | 50 |

### שלב ב: מסלול אדמין (רשת, הרשאות, נתונים)
| # | סרטון / מעבדה | קישור | ⏱ |
|---|---|---|---|
| 5 | Pods Networking (תקשורת בתוך Pod) | https://youtu.be/5cNrTU6o3Fw | 14 |
| 6 | Networking Concepts Every DevOps Engineer Must Know (DNS ועוד) | https://youtu.be/w0SQGCt-6Ro | 39 |
| 7 | Kubernetes Security Best Practices (RBAC, NetworkPolicy) - צפייה חוזרת | https://youtu.be/oBf5lrmquYI | 30 |
| 8 | **Lab 18: DNS ו-Network Policies** (צריך `minikube start --cni=calico`) | lab18-dns-network-policies.yaml | 55 |
| 9 | **Lab 19: RBAC, Service Accounts, kubeconfig** | lab19-rbac-serviceaccounts-kubeconfig.yaml | 60 |
| 10 | Kubernetes Architecture (etcd) - צפייה חוזרת | https://youtu.be/umXEmn3cMWY | 15 |
| 11 | Kasten K10 (גיבוי ברמת אפליקציה) - אופציונלי | https://youtu.be/01qcYSck1c4 | - |
| 12 | **Lab 20: גיבוי ושחזור etcd** | lab20-etcd-backup.yaml | 45 |
| 13 | Kubernetes Operator simply explained | https://youtu.be/ha3LjlD6g7g | 10 |
| 14 | **Lab 21: CRDs ו-Operator שבונים לבד** | lab21-operators-crds.yaml | 55 |
| 15 | How Prometheus Monitoring works | https://youtu.be/h4Sl21AKiDg | 22 |
| 16 | Prometheus Operator + Helm (Part 1) | https://youtu.be/QoDqxm7ybLc | 26 |
| 17 | Prometheus Exporter + ServiceMonitor (Part 2) | https://youtu.be/mLPg49b33sA | 23 |
| 18 | **Lab 22: PromQL, Alerts, Grafana** (אחרי Lab 12) | lab22-prometheus-grafana.yaml | 70 |

### שלב ג: אספקה ופלטפורמה
| # | סרטון / מעבדה | קישור | ⏱ |
|---|---|---|---|
| 19 | CI/CD Explained | https://youtu.be/AknbizcLq4w | 21 |
| 20 | What is GitOps | https://youtu.be/f5EpcWp0THw | 12 |
| 21 | ArgoCD Tutorial for Beginners | https://youtu.be/MeU5_k9ssrs | 48 |
| 22 | **Lab 23: CI/CD ו-GitOps עם ArgoCD** | lab23-gitops-argocd.yaml | 60 |
| 23 | Istio & Service Mesh simply explained | https://youtu.be/16fgzklcF7Y | 16 |
| 24 | Istio Setup in Kubernetes | https://youtu.be/voAyroDb6xk | 27 |
| 25 | **Lab 24: Istio - Canary, Header Routing, mTLS** | lab24-istio-service-mesh.yaml | 65 |
| 26 | Managed Kubernetes Cluster explained | https://youtu.be/k-V3_zxRasM | 19 |
| 27 | Containers on AWS: ECS, EKS, Fargate, ECR | https://youtu.be/AYAh6YDXuho | 25 |
| 28 | AWS EKS - Create cluster the easy way | https://youtu.be/p6xDCz00TxU | 16 |
| 29 | **Lab 25: Managed מול Self-Managed** | lab25-managed-vs-self-managed.yaml | 40 |

סה"כ: כ-9 שעות מעבדות וכ-7 שעות סרטונים.

### להעמקה ב-CI (אופציונלי, בחר כלי אחד)
- GitHub Actions: https://youtu.be/R8_veQiYBjI (32 דק')
- GitLab CI/CD: https://youtu.be/qP8kir2GUgo (69 דק')
- Jenkins Pipeline: https://youtu.be/7KCS70sCoK0 (35 דק')
- Managed cluster demo עם Helm: https://youtu.be/JGtJj_nAA2s (31 דק')

## נושאים שאין עליהם סרטון של Nana

ל-Nana אין סרטון ייעודי על: Probes, HPA, Blue-Green/Canary, DNS בקלאסטר לעומק, וגיבוי etcd. המעבדות האלה מבוססות על התיעוד הרשמי (הקישורים בתוך כל מעבדה, בכפתור "עזרים"). הנושאים האלה מכוסים בקורסים בתשלום שלה (DevOps Bootcamp, CKA).

## דרישות

- כמו במעבדות 1-14: Minikube, kubectl, helm, Git Bash.
- Lab 18 (וגם 13 ו-28): `minikube delete && minikube start --cni=calico` (אחרת NetworkPolicy לא נאכף).
- Labs 22 ו-24 (וגם 12): `minikube delete && minikube start --cpus=4 --memory=8g`.
- Labs 22, 23 ו-24 מתקינים כלים גדולים (Prometheus, ArgoCD, Istio) ומשאירים אותם מותקנים. פקודת ההסרה מודפסת בניקוי.

## דברים שלא נבדקו (ניחושים)

- לא כל המעבדות הורצו על קלאסטר אמיתי. נבדקו רק: מבנה YAML, תחביר bash של כל הסקריפטים, ותקינות ה-YAML שבתוכם.
- Lab 20: נתיבי התעודות של etcd ב-Minikube (`/var/lib/minikube/certs/etcd/`) ו-`minikube cp` מה-Node למחשב.
- Lab 21: ה-Image `alpine/k8s:1.35.11` (kubectl + shell) עבור ה-Operator.
- Lab 22: שמות ה-Services של kube-prometheus-stack עם release בשם monitoring. ההקמה נעצרת אם ה-Stack מ-Lab 12 עדיין מותקן (התנגשות שמות).
- Lab 24: התקנת Istio דרך Helm, ו-`minikube tunnel` ב-Lab 25 על Windows (עשוי לבקש הרשאות מנהל).

</div>
