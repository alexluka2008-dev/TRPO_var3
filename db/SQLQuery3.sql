USE master;
GO
EXEC xp_instance_regwrite N'HKEY_LOCAL_MACHINE', N'Software\Microsoft\MSSQLServer\MSSQLServer', N'LoginMode', REG_DWORD, 2;
GO
IF NOT EXISTS (SELECT * FROM sys.server_principals WHERE name = N'banya_user')
BEGIN
    CREATE LOGIN banya_user WITH PASSWORD = N'Banya12345!', CHECK_POLICY = OFF;
    ALTER SERVER ROLE sysadmin ADD MEMBER banya_user;
END
GO
