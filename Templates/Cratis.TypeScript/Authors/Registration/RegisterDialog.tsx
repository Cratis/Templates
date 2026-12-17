// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { CommandDialog } from '@cratis/components/CommandDialog';
import { InputTextField } from '@cratis/components/CommandForm';
import { MdEdit } from 'react-icons/md';
import { Guid } from '@cratis/fundamentals';
import { RegisterAuthor } from 'Api/Authors/Registration/RegisterAuthor';

export const RegisterDialog = () => {
    return (
        <CommandDialog
            command={RegisterAuthor}
            initialValues={{ id: Guid.create() }}
            title='Register author'
            okLabel='Register'
            cancelLabel='Cancel'>
            <InputTextField<RegisterAuthor>
                value={c => c.name}
                title='Name'
                icon={<MdEdit />} />
        </CommandDialog>
    );
};
