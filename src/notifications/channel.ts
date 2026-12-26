import notifee from '@notifee/react-native';

/** Android descarta los avisos sin canal. */
export async function reminderChannel() {
  const channelId = await notifee.createChannel({ id: 'docash-general', name: 'Docash' });
  return { channelId, pressAction: { id: 'default' } };
}
