from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from app import main


class SearchFailureTest(IsolatedAsyncioTestCase):
    async def test_log_search_error_without_sending_exception_to_chat(self):
        with (
            patch.object(main, 'find_title', side_effect=RuntimeError('missing collection')),
            patch.object(main.cl, 'Message') as message,
            self.assertLogs(level='ERROR') as logs,
        ):
            message.return_value.send = AsyncMock()
            await main.main(SimpleNamespace(content='Finding Nemo'))

        self.assertIn('missing collection', logs.output[0])
        message.assert_called_once_with(content='❌ Movie search failed. Please try again.')
        message.return_value.send.assert_awaited_once()
