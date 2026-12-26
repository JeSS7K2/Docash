import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { fetchAssistantCloudConfig } from '../src/assistant/cloudTransport';
import { useSettings } from '../src/state/useSettings';
import OnboardingGate from '../src/ui/components/OnboardingGate';

jest.mock('../src/assistant/cloudTransport', () => ({ fetchAssistantCloudConfig: jest.fn(async () => ({})) }));
jest.mock('../src/config/flags', () => ({ ASSISTANT_CLOUD_UI: true }));

const has = (tree: renderer.ReactTestRenderer, testID: string) => tree.root.findAll(node => node.props.testID === testID).length > 0;
const press = async (tree: renderer.ReactTestRenderer, testID: string) => {
  await act(async () => { tree.root.findAll(node => node.props.testID === testID && node.props.onPress)[0].props.onPress(); });
};

it('welcomes once, then introduces Plus once to an account that has it', async () => {
  useSettings.setState({ onboardingSeen: false, plusOnboardingSeen: false });
  const open = jest.fn();
  let tree!: renderer.ReactTestRenderer;
  await act(async () => { tree = renderer.create(<OnboardingGate ready email="uno@example.test" busy={false} onOpenAssistant={open} />); });
  expect(has(tree, 'onboarding-welcome')).toBe(true);
  for (let step = 0; step < 4; step++) await press(tree, 'onboarding-welcome-next');
  expect(useSettings.getState().onboardingSeen).toBe(true);
  expect(has(tree, 'onboarding-plus')).toBe(true);
  for (let step = 0; step < 4; step++) await press(tree, 'onboarding-plus-next');
  expect(open).toHaveBeenCalled();
  expect(has(tree, 'onboarding-plus')).toBe(false);
  act(() => tree.unmount());
});

it('says nothing about Plus to an account without it', async () => {
  useSettings.setState({ onboardingSeen: true, plusOnboardingSeen: false });
  jest.mocked(fetchAssistantCloudConfig).mockRejectedValueOnce(new Error('plus_required'));
  let tree!: renderer.ReactTestRenderer;
  await act(async () => { tree = renderer.create(<OnboardingGate ready email="dos@example.test" busy={false} onOpenAssistant={jest.fn()} />); });
  expect(tree.toJSON()).toBeNull();
  act(() => tree.unmount());
});
