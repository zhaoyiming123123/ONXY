import { Badge, Card, EmptyState, PageHeader } from '../components/ui'
import type { ModuleDefinition } from '../app/moduleRegistry'
import { MODULE_CONTENT } from './registry'

export function ModulePage({ module }: { module: ModuleDefinition }) {
  const content = MODULE_CONTENT[module.id]

  return (
    <div className="homeSections">
      <PageHeader
        eyebrow={`模块 / ${module.label}`}
        title={module.label}
        description={module.description}
        actions={<Badge tone="muted">待接入</Badge>}
      />

      <div className="gridTwo">
        <Card title="当前状态" subtitle="已接入真实数据">
          <EmptyState
            title="尚未接入"
            description={content.note}
            badge={<Badge tone="muted">待接入</Badge>}
          />
        </Card>

        <Card title="计划功能" subtitle="已开放功能">
          <ul className="featureList">
            {content.features.map((feature) => (
              <li key={feature}>{feature}</li>
            ))}
          </ul>
        </Card>
      </div>

      <Card title="入口" subtitle="可用入口">
        <EmptyState
          title="入口尚未配置"
          description="条目清单会在盘点与确认后导入，不会自动猜测路径或命令。"
          badge={<Badge tone="muted">待接入</Badge>}
        />
      </Card>
    </div>
  )
}
