import type { Meta, StoryObj } from '@storybook/react';
import { McpEnabledRow } from '@/components/settings/mcp-setting';

const meta = {
  title: 'Settings/McpEnabledRow',
  component: McpEnabledRow,
  args: {
    enabled: true,
    onEnabledChange: () => undefined,
  },
  decorators: [
    (Story) => (
      <div className="mx-auto w-[640px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof McpEnabledRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Enabled: Story = {};
export const Disabled: Story = { args: { enabled: false } };
export const Saving: Story = { args: { pending: true } };
